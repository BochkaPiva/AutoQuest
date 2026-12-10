create table madzone.game_push_devices (
  id uuid primary key,
  player_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique check (length(endpoint) between 10 and 4096),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth_secret text not null check (auth_secret ~ '^[A-Za-z0-9_-]{22}$')
);

create table madzone.game_push_preferences (
  device_id uuid references madzone.game_push_devices (id) on delete cascade,
  game_id uuid,
  player_id uuid,
  primary key (device_id, game_id),
  foreign key (game_id, player_id) references madzone.game_starters (game_id, player_id) on delete cascade
);
create index game_push_preferences_membership_idx on madzone.game_push_preferences (game_id, player_id);

create table madzone.game_push_jobs (
  audit_id bigint references madzone.game_audit_events (id) on delete cascade,
  device_id uuid,
  game_id uuid,
  status text not null default 'pending' check (status in ('pending','sending','sent','failed','expired','cancelled')),
  due_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  attempts smallint not null default 0,
  lease_id uuid,
  lease_until timestamptz,
  primary key (audit_id, device_id),
  foreign key (device_id, game_id) references madzone.game_push_preferences (device_id, game_id) on delete cascade
);
create index game_push_jobs_preference_idx on madzone.game_push_jobs (device_id, game_id);
create index game_push_jobs_due_idx on madzone.game_push_jobs (due_at) where status = 'pending';

alter table madzone.game_push_devices enable row level security;
alter table madzone.game_push_preferences enable row level security;
alter table madzone.game_push_jobs enable row level security;
revoke all on madzone.game_push_devices, madzone.game_push_preferences, madzone.game_push_jobs from public, anon, authenticated;

create function public.game_push_enabled(game uuid, device uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from madzone.game_push_preferences p
    where p.game_id = game and p.device_id = device and p.player_id = (select auth.uid()));
$$;

create function public.set_game_push_preference(game uuid, device uuid, enabled boolean,
  subscription_url text default null, subscription_key text default null, subscription_auth text default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare player uuid := (select auth.uid());
begin
  perform madzone.require_player_profile();
  if device is null or enabled is null then return false; end if;
  if not enabled then
    delete from madzone.game_push_preferences p where p.device_id = device and p.game_id = game and p.player_id = player;
    return true;
  end if;

  if not exists (
    select 1 from madzone.game_starters s join madzone.games g on g.id = s.game_id and g.published and g.moderated_at is null
    where s.game_id = game and s.player_id = player
      and not exists (select 1 from madzone.game_disqualifications d where d.game_id = s.game_id and d.team_id = s.team_id)
  ) then return false; end if;
  if subscription_url is null or subscription_key is null or subscription_auth is null then return false; end if;

  insert into madzone.game_push_devices as d (id, player_id, endpoint, p256dh, auth_secret)
  values (device, player, subscription_url, subscription_key, subscription_auth)
  on conflict (id) do update set player_id = excluded.player_id, endpoint = excluded.endpoint,
    p256dh = excluded.p256dh, auth_secret = excluded.auth_secret
  where d.player_id = excluded.player_id or d.endpoint = excluded.endpoint;
  if not found then return false; end if;
  delete from madzone.game_push_preferences p where p.device_id = device and p.player_id <> player;
  insert into madzone.game_push_preferences (device_id, game_id, player_id) values (device, game, player)
  on conflict do nothing;
  return true;
exception when unique_violation or check_violation then
  return false;
end;
$$;

create function public.detach_game_push_device(device uuid) returns void
language sql security definer set search_path = '' as $$
  delete from madzone.game_push_devices d where d.id = device and d.player_id = (select auth.uid());
$$;

create function madzone.game_notice_event_relevant(event madzone.game_audit_events, p_team uuid) returns boolean
language sql stable set search_path = '' as $$
  select (event.team_id is null or event.team_id = p_team)
    and (event.kind not in ('riddle_solved','stage_opened','announce','incident_unlock') or (
      exists (select 1 from madzone.game_clock(event.game_id, statement_timestamp()) clock where clock.phase in ('active','paused'))
      and (event.stage_position is null or exists (
        select 1 from madzone.room_progress p where p.game_id = event.game_id and p.team_id = p_team
        and p.stage_position = event.stage_position and p.finished_at is null
      ) or (event.kind in ('announce','incident_unlock') and not exists (
        select 1 from madzone.room_progress p where p.game_id = event.game_id and p.team_id = p_team
      ) and event.stage_position = (select min(s.position) from madzone.game_stages s where s.game_id = event.game_id)))
    ))
    and (event.kind <> 'incident_unlock' or exists (select 1 from madzone.room_riddle_solves solved
      where solved.game_id = event.game_id and solved.team_id = p_team and solved.stage_position = event.stage_position))
    and (event.kind not in ('start','pause','resume','finish') or not exists (
      select 1 from madzone.game_audit_events newer where newer.game_id = event.game_id and newer.id > event.id
        and newer.kind in ('start','pause','resume','finish')
    ))
    and (event.kind <> 'results_confirmed' or not exists (
      select 1 from madzone.game_audit_events newer where newer.game_id = event.game_id and newer.id > event.id
        and newer.kind = 'results_reopened'
    ));
$$;

create or replace function madzone.telegram_game_job_allowed(p_job bigint) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from madzone.telegram_notice_jobs j
    join madzone.games g on g.id = j.game_id and g.published and g.moderated_at is null
    join madzone.game_starters s on s.game_id = j.game_id and s.player_id = j.player_id
    left join madzone.game_telegram_preferences p on p.game_id = j.game_id and p.player_id = j.player_id
    left join madzone.game_audit_events a on a.id = j.audit_id
    where j.id = p_job and j.expires_at > statement_timestamp() and coalesce(p.enabled, j.audit_id is null)
      and (j.audit_id is null or (p.updated_at <= a.occurred_at and madzone.game_notice_event_relevant(a, s.team_id)
        and not exists (select 1 from madzone.game_disqualifications d where d.game_id = s.game_id and d.team_id = s.team_id)))
  );
$$;

create function madzone.queue_push_game_event() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into madzone.game_push_jobs (audit_id, device_id, game_id, expires_at)
  select new.id, p.device_id, new.game_id, new.occurred_at + case
    when new.kind = 'results_confirmed' then interval '12 hours'
    when new.kind in ('riddle_solved','stage_opened','incident_unlock') then interval '5 minutes'
    else interval '15 minutes' end
  from madzone.game_push_preferences p
  join madzone.game_starters s on s.game_id = p.game_id and s.player_id = p.player_id
  where p.game_id = new.game_id and (new.team_id is null or new.team_id = s.team_id)
    and (new.kind not in ('announce','incident_unlock') or madzone.game_notice_event_relevant(new, s.team_id))
    and not exists (select 1 from madzone.game_disqualifications d where d.game_id = s.game_id and d.team_id = s.team_id)
  on conflict (audit_id, device_id) do nothing;
  return new;
end;
$$;

create trigger queue_push_game_event after insert on madzone.game_audit_events for each row
when (new.kind in ('start','pause','resume','finish','announce','riddle_solved','stage_opened','team_finished','results_confirmed',
  'incident_unlock','incident_skip','incident_reinstate'))
execute function madzone.queue_push_game_event();

create function madzone.game_push_job_allowed(j madzone.game_push_jobs) returns boolean
language sql stable set search_path = '' as $$
  select j.expires_at > statement_timestamp() and exists (
    select 1 from madzone.game_push_preferences p
    join madzone.game_push_devices device on device.id = p.device_id and device.player_id = p.player_id
    join madzone.games g on g.id = p.game_id and g.published and g.moderated_at is null
    join madzone.game_starters s on s.game_id = p.game_id and s.player_id = p.player_id
    join madzone.game_audit_events a on a.id = j.audit_id
    where p.device_id = j.device_id and p.game_id = j.game_id
      and madzone.game_notice_event_relevant(a, s.team_id)
      and not exists (select 1 from madzone.game_disqualifications d where d.game_id = s.game_id and d.team_id = s.team_id)
  );
$$;

create function public.claim_game_push_jobs(batch_size integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare jobs jsonb;
begin
  update madzone.game_push_jobs set status = case when attempts >= 4 then 'failed' else 'pending' end,
    lease_id = null, lease_until = null where status = 'sending' and lease_until <= statement_timestamp();
  update madzone.game_push_jobs j set status = case when j.expires_at <= statement_timestamp()
    then 'expired' else 'cancelled' end where j.status = 'pending' and not madzone.game_push_job_allowed(j);
  with eligible as (
    select j.audit_id, j.device_id from madzone.game_push_jobs j
    where j.status = 'pending' and j.due_at <= statement_timestamp()
    order by j.due_at, j.audit_id limit greatest(1, least(coalesce(batch_size, 12), 20)) for update skip locked
  ), claimed as (
    update madzone.game_push_jobs j set status = 'sending', attempts = j.attempts + 1,
      lease_id = gen_random_uuid(), lease_until = statement_timestamp() + interval '1 minute'
    from eligible where j.audit_id = eligible.audit_id and j.device_id = eligible.device_id returning j.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('audit', j.audit_id::text, 'device', j.device_id, 'lease', j.lease_id,
    'game', j.game_id, 'expires', extract(epoch from j.expires_at)::bigint, 'title', g.title,
    'kind', case when a.kind = 'announce' then a.notice_kind
      when a.kind = 'incident_unlock' or (a.kind = 'stage_opened' and exists (select 1 from madzone.game_stage_points p
        where p.game_id = j.game_id and p.stage_position = a.stage_position and p.riddle is null)) then 'riddle_solved'
      else a.kind end,
    'subscription', jsonb_build_object('endpoint', d.endpoint, 'keys', jsonb_build_object('p256dh', d.p256dh, 'auth', d.auth_secret))
  )), '[]'::jsonb) into jobs
  from claimed j join madzone.games g on g.id = j.game_id join madzone.game_audit_events a on a.id = j.audit_id
  join madzone.game_push_devices d on d.id = j.device_id;
  return jobs;
end;
$$;

create function public.can_send_game_push(job bigint, device uuid, lease uuid, endpoint text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from madzone.game_push_jobs j join madzone.game_push_devices d on d.id = j.device_id
    where j.audit_id = job and j.device_id = device and j.lease_id = lease and j.status = 'sending'
      and j.lease_until > statement_timestamp() and d.endpoint = endpoint and madzone.game_push_job_allowed(j)
  );
$$;

create function public.finish_game_push_job(job bigint, device uuid, lease uuid, outcome text, endpoint text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if outcome = 'gone' then
    delete from madzone.game_push_devices d
    where d.id = device and d.endpoint = finish_game_push_job.endpoint and exists (
      select 1 from madzone.game_push_jobs j where j.audit_id = job and j.device_id = device and j.lease_id = lease
    );
    return;
  end if;
  update madzone.game_push_jobs j set
    status = case when outcome = 'retry' then case when j.attempts < 4 then 'pending' else 'failed' end else outcome end,
    lease_id = null, lease_until = null, due_at = statement_timestamp() + make_interval(secs => 30 * j.attempts)
  where j.audit_id = job and j.device_id = device and j.status = 'sending' and j.lease_id = lease
    and outcome in ('sent','failed','cancelled','retry');
end;
$$;

revoke all on function public.game_push_enabled(uuid,uuid), public.set_game_push_preference(uuid,uuid,boolean,text,text,text),
  public.detach_game_push_device(uuid), madzone.game_notice_event_relevant(madzone.game_audit_events,uuid), madzone.queue_push_game_event(),
  madzone.game_push_job_allowed(madzone.game_push_jobs), public.claim_game_push_jobs(integer),
  public.can_send_game_push(bigint,uuid,uuid,text), public.finish_game_push_job(bigint,uuid,uuid,text,text)
from public, anon, authenticated;
grant execute on function public.game_push_enabled(uuid,uuid), public.set_game_push_preference(uuid,uuid,boolean,text,text,text),
  public.detach_game_push_device(uuid) to authenticated;
grant execute on function public.claim_game_push_jobs(integer), public.can_send_game_push(bigint,uuid,uuid,text),
  public.finish_game_push_job(bigint,uuid,uuid,text,text) to service_role;
