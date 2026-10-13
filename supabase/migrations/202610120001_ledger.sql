-- All mutation entry points are authenticated, ownership-checked RPCs.
create table public.account_counters (
  owner uuid primary key references auth.users on delete cascade,
  revision bigint not null default 0
);
create table public.records (
  owner uuid not null references auth.users on delete cascade,
  id uuid not null,
  revision integer not null,
  payload jsonb not null,
  primary key (owner, id)
);
create table public.record_changes (
  owner uuid not null references auth.users on delete cascade,
  revision bigint not null,
  payload jsonb not null,
  primary key (owner, revision)
);
create table public.mutation_receipts (
  owner uuid not null references auth.users on delete cascade,
  operation_id uuid not null,
  result jsonb not null,
  primary key (owner, operation_id)
);
alter table public.account_counters enable row level security;
alter table public.records enable row level security;
alter table public.record_changes enable row level security;
alter table public.mutation_receipts enable row level security;
revoke all on public.account_counters, public.records, public.record_changes, public.mutation_receipts from anon, authenticated;
grant select on public.records to authenticated;
create policy own_records on public.records for select to authenticated using (owner = (select auth.uid()));

create function public.apply_record(operation_id uuid, expected_revision integer, payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  record_id uuid;
  existing public.records%rowtype;
  parent jsonb;
  receipt jsonb;
  next_payload jsonb;
  result jsonb;
  sequence bigint;
begin
  if uid is null then raise exception 'Authentication required'; end if;
  if expected_revision is null or expected_revision < 0 or operation_id is null
     or coalesce(payload->>'kind','') not in ('trip','expense') or length(payload::text) > 16000 then
    raise exception 'Invalid record';
  end if;
  record_id := (payload->>'id')::uuid;
  if record_id is null or payload->>'revision' is null or coalesce(payload->>'deleted','') not in ('true','false') then raise exception 'Invalid identity'; end if;
  insert into public.account_counters(owner) values (uid) on conflict do nothing;
  select revision into sequence from public.account_counters where owner = uid for update;
  select mr.result into receipt from public.mutation_receipts mr where mr.owner = uid and mr.operation_id = apply_record.operation_id;
  if found then return receipt; end if;
  select * into existing from public.records r where r.owner = uid and r.id = record_id;
  if coalesce(existing.revision, 0) <> expected_revision then
    if existing.payload is null then raise exception 'Record missing; resync required'; end if;
    return jsonb_build_object('conflict', true, 'record', existing.payload);
  end if;
  if existing.payload is not null and existing.payload->>'kind' <> payload->>'kind' then raise exception 'Record type cannot change'; end if;
  if payload->>'kind' = 'trip' then
    if coalesce(length(trim(payload->>'name')),0) not between 1 and 80
       or coalesce(payload->>'home','') !~ '^[A-Z]{3}$'
       or coalesce(payload->>'source','') !~ '^[A-Z]{3}$'
       or coalesce(payload->>'completed','') not in ('true','false')
       or coalesce(payload->>'start','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or coalesce(payload->>'end','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or (payload->>'start')::date > (payload->>'end')::date then raise exception 'Invalid trip'; end if;
    if existing.payload is not null and existing.payload->>'home' <> payload->>'home'
       and exists(select 1 from public.records r where r.owner = uid and r.payload->>'tripId' = record_id::text) then
      raise exception 'Trip home currency is immutable after expenses are recorded';
    end if;
  else
    select r.payload into parent from public.records r where r.owner = uid and r.id = (apply_record.payload->>'tripId')::uuid and r.payload->>'kind' = 'trip';
    if parent is null or parent->>'deleted' = 'true' then raise exception 'Trip missing or not owned by account'; end if;
    if existing.payload is not null and existing.payload->>'tripId' <> payload->>'tripId' then raise exception 'Expense cannot change trips'; end if;
    if coalesce(payload->>'amount','') !~ '^[0-9]{1,18}$'
       or (payload->>'amount')::numeric <= 0
       or coalesce(payload->>'currency','') !~ '^[A-Z]{3}$'
       or coalesce(payload->>'fee','') !~ '^[0-9]+(\.[0-9]+)?$'
       or (payload->>'fee')::numeric not between 0 and 25
       or coalesce(payload->>'category','') not in ('Food','Transport','Stay','Experiences','Shopping','Other')
       or coalesce(payload->>'actual','') not in ('true','false')
       or coalesce(payload->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or coalesce(length(payload->>'name'),0) > 80
       or coalesce(length(payload->>'note'),0) > 500 then raise exception 'Invalid expense'; end if;
    if payload->'homeAmount' <> 'null'::jsonb and coalesce(payload->>'homeAmount','') !~ '^[0-9]{1,18}$' then raise exception 'Invalid home amount'; end if;
    if payload->'rate' <> 'null'::jsonb and
       (payload->'rate'->>'home' <> parent->>'home' or payload->'rate'->>'source' <> payload->>'currency') then raise exception 'Rate currency mismatch'; end if;
  end if;
  next_payload := jsonb_set(payload, '{revision}', to_jsonb(expected_revision + 1));
  insert into public.records(owner, id, revision, payload) values (uid, record_id, expected_revision + 1, next_payload)
    on conflict (owner, id) do update set revision = excluded.revision, payload = excluded.payload;
  update public.account_counters set revision = revision + 1 where owner = uid returning revision into sequence;
  insert into public.record_changes(owner, revision, payload) values (uid, sequence, next_payload);
  result := jsonb_build_object('conflict', false, 'record', next_payload);
  insert into public.mutation_receipts(owner, operation_id, result) values (uid, apply_record.operation_id, result);
  return result;
end;
$$;
revoke all on function public.apply_record(uuid, integer, jsonb) from public, anon;
grant execute on function public.apply_record(uuid, integer, jsonb) to authenticated;

create function public.pull_records(after_revision bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); result jsonb;
begin
  if uid is null or after_revision < 0 then raise exception 'Invalid request'; end if;
  select jsonb_build_object('cursor', coalesce(max(page.revision), after_revision), 'records', coalesce(jsonb_agg(page.payload order by page.revision), '[]'::jsonb))
    into result from (select revision, payload from public.record_changes where owner = uid and revision > after_revision order by revision limit 100) page;
  return result;
end;
$$;
revoke all on function public.pull_records(bigint) from public, anon;
grant execute on function public.pull_records(bigint) to authenticated;
