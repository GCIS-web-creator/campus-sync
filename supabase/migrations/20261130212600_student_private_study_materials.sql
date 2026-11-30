-- Personal study materials are visible only to their authenticated owner.
create table if not exists public.student_private_study_materials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  subject_name text not null check (char_length(btrim(subject_name)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 500),
  default_range text not null default '' check (char_length(default_range) <= 160),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists student_private_study_materials_owner_updated_idx
  on public.student_private_study_materials (user_id, updated_at desc);

alter table public.student_private_study_materials enable row level security;

revoke all on public.student_private_study_materials from anon, authenticated;
grant select, insert, update, delete on public.student_private_study_materials to authenticated;
grant select, insert, update, delete on public.student_private_study_materials to service_role;

drop policy if exists student_private_study_materials_owner_all on public.student_private_study_materials;
create policy student_private_study_materials_owner_all
  on public.student_private_study_materials
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

alter table public.student_study_sessions
  add column if not exists custom_material_id uuid
    references public.student_private_study_materials(id) on delete set null;

create index if not exists student_study_sessions_private_material_started_idx
  on public.student_study_sessions (custom_material_id, started_at desc)
  where custom_material_id is not null;

-- A student may only link a private material they own to their own study session.
create or replace function public.validate_student_study_session_private_material_owner()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if new.custom_material_id is not null and not exists (
    select 1
    from public.student_private_study_materials material
    where material.id = new.custom_material_id
      and material.user_id = new.user_id
  ) then
    raise exception 'The selected private material does not belong to this student.';
  end if;
  return new;
end;
$function$;

revoke all on function public.validate_student_study_session_private_material_owner() from public, anon, authenticated;

drop trigger if exists validate_student_study_session_private_material_owner
  on public.student_study_sessions;

create trigger validate_student_study_session_private_material_owner
before insert or update of custom_material_id, user_id
on public.student_study_sessions
for each row
execute function public.validate_student_study_session_private_material_owner();
