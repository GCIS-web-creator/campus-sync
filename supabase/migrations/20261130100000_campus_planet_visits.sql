-- Planet visits: every planet can be visited unless its owner opts out,
-- and each warp to another planet costs 30 MP.

-- Flip the default once. Running this file again must not undo later opt-outs.
do $block$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'campus_planets'
      and column_name = 'is_public' and column_default = 'false'
  ) then
    alter table public.campus_planets alter column is_public set default true;
    update public.campus_planets set is_public = true where is_public = false;
  end if;
end;
$block$;

-- The MP ledger keeps its existing 'travel_spend' shape (exactly -30 MP).
-- The idempotency key prevents double charges when a client retries.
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

  if not found or v_target.user_id = p_user_id or not v_target.is_public then
    raise exception 'この惑星は訪問できません。';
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
