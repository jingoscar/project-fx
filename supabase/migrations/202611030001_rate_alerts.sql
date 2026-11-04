-- Daily/weekly rate alerts, keyed by the device's APNs token (no account needed).
-- Knowing a token is what proves ownership, so the table itself is never readable by app users.
create table public.rate_alerts (
  token text not null check (token ~ '^[0-9a-f]{64,200}$'),
  source text not null check (source ~ '^[A-Z]{3}$'),
  home text not null check (home ~ '^[A-Z]{3}$'),
  frequency text not null check (frequency in ('daily', 'weekly')),
  time_zone text not null,
  -- Local calendar day of the last claim, and the observation date last sent (daily alerts only send new observations).
  last_sent date,
  last_rate date,
  created_at timestamptz not null default now(),
  primary key (token, source, home),
  check (source <> home)
);
alter table public.rate_alerts enable row level security;
revoke all on table public.rate_alerts from public, anon, authenticated;
grant select, update, delete on table public.rate_alerts to service_role;

create function public.set_rate_alert(p_token text, p_source text, p_home text, p_frequency text, p_time_zone text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_time_zone) then
    raise exception 'Unknown time zone' using errcode = '22023';
  end if;
  if (select count(*) from public.rate_alerts where token = p_token and (source, home) <> (p_source, p_home)) >= 20 then
    raise exception 'Too many rate alerts on this device' using errcode = '54000';
  end if;
  -- Shifting by twelve hours (the end of the send window) gives a morning sign-up today's alert and a later one starts tomorrow.
  insert into public.rate_alerts (token, source, home, frequency, time_zone, last_sent)
  values (p_token, p_source, p_home, p_frequency, p_time_zone, ((now() at time zone p_time_zone) - interval '12 hours')::date)
  on conflict (token, source, home) do update set frequency = excluded.frequency, time_zone = excluded.time_zone;
end $$;

-- Without a pair, removes every alert for the device.
create function public.remove_rate_alerts(p_token text, p_source text default null, p_home text default null)
returns void language sql security definer set search_path = '' as $$
  delete from public.rate_alerts a where a.token = p_token and (p_source is null or (a.source = p_source and a.home = p_home));
$$;

-- Marks due alerts as sent in the same statement that returns them, so overlapping runs never send twice.
-- Due: 9:00-11:59 local, not yet claimed today, and Mondays only for weekly alerts.
create function public.claim_rate_alerts()
returns table (token text, source text, home text, frequency text, last_rate date)
language sql security definer set search_path = '' as $$
  update public.rate_alerts a set last_sent = (now() at time zone a.time_zone)::date
  where extract(hour from now() at time zone a.time_zone) between 9 and 11
    and (a.last_sent is null or a.last_sent < (now() at time zone a.time_zone)::date)
    and (a.frequency = 'daily' or extract(isodow from now() at time zone a.time_zone) = 1)
  returning a.token, a.source, a.home, a.frequency, a.last_rate;
$$;

revoke execute on function public.set_rate_alert(text, text, text, text, text) from public;
revoke execute on function public.remove_rate_alerts(text, text, text) from public;
-- Supabase's default privileges grant new functions to anon/authenticated directly, so revoke from them explicitly.
revoke execute on function public.claim_rate_alerts() from public, anon, authenticated;
grant execute on function public.set_rate_alert(text, text, text, text, text) to anon, authenticated;
grant execute on function public.remove_rate_alerts(text, text, text) to anon, authenticated;
grant execute on function public.claim_rate_alerts() to service_role;
