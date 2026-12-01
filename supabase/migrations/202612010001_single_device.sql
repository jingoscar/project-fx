-- One iPhone per account. Signing in on a device signs every other session out, which deletes those sessions,
-- but an access token already issued stays valid until it expires. Sync therefore checks that the token's
-- session still exists, so a signed-out device can neither upload nor download records with a leftover token.
create or replace function public.require_active_session()
returns void language plpgsql stable security definer set search_path = '' as $$
declare sid uuid;
begin
  begin
    sid := nullif(auth.jwt()->>'session_id', '')::uuid;
  exception when invalid_text_representation then sid := null;
  end;
  if sid is null or not exists (select 1 from auth.sessions s where s.id = sid and s.user_id = auth.uid()) then
    raise exception 'Session revoked';
  end if;
end;
$$;
revoke all on function public.require_active_session() from public, anon, authenticated;

-- Unchanged from 202611100001_piggybanks.sql apart from the session check.
create or replace function public.apply_record(operation_id uuid, expected_revision integer, payload jsonb)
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
  perform public.require_active_session();
  if expected_revision is null or expected_revision < 0 or operation_id is null
     or coalesce(payload->>'kind','') not in ('trip','expense','piggy','deposit') or length(payload::text) > 16000 then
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
  elsif payload->>'kind' = 'piggy' then
    if coalesce(length(trim(payload->>'name')),0) not between 1 and 60
       or coalesce(payload->>'currency','') !~ '^[A-Z]{3}$'
       or coalesce(payload->>'target','') !~ '^[0-9]{1,18}$'
       or (payload->>'target')::numeric <= 0
       or coalesce(payload->>'counts','') not in ('true','false')
       or coalesce(payload->>'start','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or coalesce(payload->>'end','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or (payload->>'start')::date > (payload->>'end')::date
       or (payload ? 'background' and coalesce(payload->>'background','') !~ '^(scene:[a-z]{1,20}|[A-Za-z0-9_-]+\.(jpe?g|png|heic))$')
       or (payload->'reminder' is not null and payload->'reminder' <> 'null'::jsonb and (
         coalesce(payload->'reminder'->>'frequency','') not in ('daily','weekly','monthly')
         or coalesce(payload->'reminder'->>'hour','') !~ '^[0-9]{1,2}$' or (payload->'reminder'->>'hour')::int > 23
         or coalesce(payload->'reminder'->>'minute','') !~ '^[0-9]{1,2}$' or (payload->'reminder'->>'minute')::int > 59
         or coalesce(payload->'reminder'->>'weekday','') !~ '^[1-7]$'
         or coalesce(payload->'reminder'->>'day','') !~ '^[0-9]{1,2}$' or (payload->'reminder'->>'day')::int not between 1 and 28))
       then raise exception 'Invalid piggybank'; end if;
    if existing.payload is not null and (existing.payload->>'counts' <> payload->>'counts' or existing.payload->>'currency' <> payload->>'currency') then
      raise exception 'Piggybank spending and currency are fixed at creation';
    end if;
  elsif payload->>'kind' = 'deposit' then
    select r.payload into parent from public.records r where r.owner = uid and r.id = (apply_record.payload->>'piggyId')::uuid and r.payload->>'kind' = 'piggy';
    if parent is null or (parent->>'deleted' = 'true' and payload->>'deleted' <> 'true') then raise exception 'Piggybank missing or not owned by account'; end if;
    if existing.payload is not null and existing.payload->>'piggyId' <> payload->>'piggyId' then raise exception 'Deposit cannot change piggybanks'; end if;
    if coalesce(payload->>'direction','') not in ('in','out')
       or coalesce(payload->>'amount','') !~ '^[0-9]{1,18}$'
       or (payload->>'amount')::numeric <= 0
       or coalesce(payload->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or coalesce(length(payload->>'note'),0) > 200 then raise exception 'Invalid deposit'; end if;
  else
    if not (payload ? 'tripId') then raise exception 'Invalid expense'; end if;
    -- A counted piggybank deposit. Deleting the piggybank first detaches these (piggyId removed), so spending history stays.
    if payload->>'piggyId' is not null then
      if payload->>'tripId' is not null then raise exception 'Piggybank deposits belong to Everyday'; end if;
      select r.payload into parent from public.records r where r.owner = uid and r.id = (apply_record.payload->>'piggyId')::uuid and r.payload->>'kind' = 'piggy';
      if parent is null or (parent->>'deleted' = 'true' and payload->>'deleted' <> 'true') then raise exception 'Piggybank missing or not owned by account'; end if;
      if existing.payload->>'piggyId' is not null and existing.payload->>'piggyId' <> payload->>'piggyId' then raise exception 'Expense cannot change piggybanks'; end if;
      parent := null;
    end if;
    if payload->>'tripId' is not null then
      select r.payload into parent from public.records r where r.owner = uid and r.id = (apply_record.payload->>'tripId')::uuid and r.payload->>'kind' = 'trip';
      if parent is null or parent->>'deleted' = 'true' then raise exception 'Trip missing or not owned by account'; end if;
    end if;
    if existing.payload->>'tripId' is not null and existing.payload->>'tripId' is distinct from payload->>'tripId' then raise exception 'Expense cannot change trips'; end if;
    if coalesce(payload->>'amount','') !~ '^[0-9]{1,18}$'
       or (payload->>'amount')::numeric <= 0
       or coalesce(payload->>'currency','') !~ '^[A-Z]{3}$'
       or coalesce(payload->>'fee','') !~ '^[0-9]+(\.[0-9]+)?$'
       or (payload->>'fee')::numeric not between 0 and 25
       or coalesce(payload->>'category','') not in ('Food','Transport','Stay','Experiences','Shopping','Other')
       or coalesce(payload->>'actual','') not in ('true','false')
       or coalesce(payload->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or coalesce(length(payload->>'name'),0) > 80
       or coalesce(length(payload->>'note'),0) > 500
       or coalesce(payload->>'source','manual') not in ('manual','wallet')
       or coalesce(payload->>'review','false') not in ('true','false') then raise exception 'Invalid expense'; end if;
    if payload->'homeAmount' <> 'null'::jsonb and coalesce(payload->>'homeAmount','') !~ '^[0-9]{1,18}$' then raise exception 'Invalid home amount'; end if;
    if payload->'rate' <> 'null'::jsonb and (payload->'rate'->>'source' <> payload->>'currency'
       or coalesce(payload->'rate'->>'home','') !~ '^[A-Z]{3}$'
       or (parent is not null and payload->'rate'->>'home' <> parent->>'home')) then raise exception 'Rate currency mismatch'; end if;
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

-- Unchanged from 202610120001_ledger.sql apart from the session check.
create or replace function public.pull_records(after_revision bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); result jsonb;
begin
  if uid is null or after_revision < 0 then raise exception 'Invalid request'; end if;
  perform public.require_active_session();
  select jsonb_build_object('cursor', coalesce(max(page.revision), after_revision), 'records', coalesce(jsonb_agg(page.payload order by page.revision), '[]'::jsonb))
    into result from (select revision, payload from public.record_changes where owner = uid and revision > after_revision order by revision limit 100) page;
  return result;
end;
$$;
revoke all on function public.pull_records(bigint) from public, anon;
grant execute on function public.pull_records(bigint) to authenticated;
