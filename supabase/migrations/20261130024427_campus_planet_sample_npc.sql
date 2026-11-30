-- Store a clearly identified sample planet owner outside the student account/profile tables.
create table if not exists private.campus_planet_sample_npcs (
  id uuid primary key,
  npc_key text not null unique,
  owner_name text not null check (char_length(trim(owner_name)) between 1 and 40),
  planet_name text not null check (char_length(trim(planet_name)) between 1 and 40),
  planet_asset_id text not null check (planet_asset_id ~ '^planet-(00[1-9]|0[1-4][0-9]|050)$'),
  civilization_stage smallint not null check (civilization_stage between 0 and 5),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table private.campus_planet_sample_npcs enable row level security;
revoke all on table private.campus_planet_sample_npcs from public, anon, authenticated, service_role;

comment on table private.campus_planet_sample_npcs is
  'A non-login sample NPC used to demonstrate CampusSync planet visits; not a student or Auth account.';

insert into private.campus_planet_sample_npcs (
  id, npc_key, owner_name, planet_name, planet_asset_id, civilization_stage, is_active
) values (
  'a0260000-0000-4000-8000-000000000026',
  'auroria-guide',
  'オーロリア案内BOT',
  'オーロリア',
  'planet-026',
  5,
  true
)
on conflict (npc_key) do update set
  owner_name = excluded.owner_name,
  planet_name = excluded.planet_name,
  planet_asset_id = excluded.planet_asset_id,
  civilization_stage = excluded.civilization_stage,
  is_active = excluded.is_active,
  updated_at = now();

create or replace function public.campus_list_planet_sample_npcs()
returns table (
  id uuid,
  owner_name text,
  planet_name text,
  planet_asset_id text,
  civilization_stage smallint
)
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then
    raise exception 'サンプル訪問先はサーバー経由でのみ取得できます。';
  end if;

  return query
    select n.id, n.owner_name, n.planet_name, n.planet_asset_id, n.civilization_stage
    from private.campus_planet_sample_npcs n
    where n.is_active
    order by n.created_at, n.id;
end;
$function$;

revoke all on function public.campus_list_planet_sample_npcs() from public, anon, authenticated;
grant execute on function public.campus_list_planet_sample_npcs() to service_role;

create or replace function public.campus_purchase_planet_visit(
  p_user_id uuid,
  p_visit_id uuid,
  p_target_planet_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_planet public.campus_planets%rowtype;
  v_target public.campus_planets%rowtype;
  v_is_sample_npc boolean := false;
  v_balance bigint;
  v_source_key text;
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' then
    raise exception 'サーバー経由の惑星訪問のみ許可されています。';
  end if;
  if p_user_id is null or p_visit_id is null or p_target_planet_id is null then
    raise exception '惑星訪問の内容を確認できません。';
  end if;

  select * into v_planet
  from public.campus_planets p
  where p.user_id = p_user_id
  for update;

  if not found then
    raise exception '惑星データが見つかりません。';
  end if;
  if v_planet.civilization_stage < 4 then
    raise exception '惑星訪問は高度文明以上で利用できます。';
  end if;

  select * into v_target
  from public.campus_planets p
  where p.id = p_target_planet_id;

  if found then
    if v_target.user_id = p_user_id or not v_target.is_public then
      raise exception 'この惑星は訪問できません。';
    end if;
  else
    select exists (
      select 1
      from private.campus_planet_sample_npcs n
      where n.id = p_target_planet_id
        and n.is_active
    ) into v_is_sample_npc;

    if not v_is_sample_npc then
      raise exception 'この惑星は訪問できません。';
    end if;
  end if;

  v_source_key := 'visit:' || p_visit_id::text || ':' || p_target_planet_id::text;

  select coalesce(sum(l.amount), 0)::bigint into v_balance
  from public.campus_planet_mp_ledger l
  where l.planet_id = v_planet.id;

  -- A retry of the same visit is free and returns the current balance.
  if exists (
    select 1 from public.campus_planet_mp_ledger l
    where l.planet_id = v_planet.id and l.source_key = v_source_key
      and l.entry_type = 'travel_spend'
  ) then
    return jsonb_build_object('success', true, 'already_charged', true, 'spent_mp', 0, 'balance', v_balance);
  end if;

  if v_balance < 30 then
    raise exception 'MPが不足しています。必要: 30 MP / 所持: % MP', v_balance;
  end if;

  insert into public.campus_planet_mp_ledger(
    planet_id, user_id, amount, entry_type, source_key, description
  ) values (
    v_planet.id, p_user_id, -30, 'travel_spend', v_source_key, '惑星訪問ワープ'
  );

  return jsonb_build_object('success', true, 'already_charged', false, 'spent_mp', 30, 'balance', v_balance - 30);
end;
$function$;

revoke all on function public.campus_purchase_planet_visit(uuid,uuid,uuid)
  from public, anon, authenticated;
grant execute on function public.campus_purchase_planet_visit(uuid,uuid,uuid)
  to service_role;
