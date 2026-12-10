create table madzone.game_telegram_preferences (
  game_id uuid,
  player_id uuid,
  enabled boolean not null,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (game_id, player_id),
  foreign key (game_id, player_id) references madzone.game_starters (game_id, player_id) on delete cascade
);
alter table madzone.game_telegram_preferences enable row level security;
revoke all on madzone.game_telegram_preferences from public, anon, authenticated;

alter table madzone.telegram_notice_jobs alter column version drop not null;
alter table madzone.telegram_notice_jobs add column audit_id bigint references madzone.game_audit_events(id) on delete cascade,
  add unique (audit_id, player_id), add check (num_nonnulls(version, audit_id) = 1);
alter table madzone.telegram_notice_jobs drop constraint telegram_notice_jobs_status_check;
alter table madzone.telegram_notice_jobs add constraint telegram_notice_jobs_status_check
  check (status in ('pending','sending','sent','unavailable','failed','uncertain','expired','cancelled'));

create function madzone.game_telegram_preference(p_game uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('enabled', coalesce(p.enabled,false), 'available', coalesce(c.reachable,false))
  from madzone.game_starters s join madzone.games g on g.id = s.game_id and g.published and g.moderated_at is null
  left join madzone.game_telegram_preferences p on p.game_id = s.game_id and p.player_id = s.player_id
  left join madzone.telegram_connections c on c.player_id = s.player_id
  where s.game_id = p_game and s.player_id = (select auth.uid());
$$;

create function public.set_game_telegram_preference(game uuid, enabled boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  player uuid := (select auth.uid());
  current_preference jsonb;
begin
  perform madzone.require_player_profile();
  current_preference := madzone.game_telegram_preference(game);
  if enabled is null or current_preference is null then return null; end if;
  if enabled and not (current_preference->>'available')::boolean then
    return madzone.game_room(game);
  end if;
  insert into madzone.game_telegram_preferences as p (game_id, player_id, enabled)
  values (game, player, enabled)
  on conflict (game_id, player_id) do update set enabled = excluded.enabled, updated_at = clock_timestamp()
    where p.enabled is distinct from excluded.enabled;
  if not enabled then
    update madzone.telegram_notice_jobs j set status = 'cancelled'
    where j.game_id = game and j.player_id = player and j.status = 'pending';
  end if;
  return madzone.game_room(game);
end;
$$;

create function madzone.queue_telegram_game_event() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into madzone.telegram_notice_jobs (game_id, audit_id, player_id, chat_id, status, expires_at)
  select new.game_id, new.id, s.player_id, c.chat_id, 'pending',
    new.occurred_at + case when new.kind = 'results_confirmed' then interval '12 hours'
      when new.kind in ('riddle_solved','stage_opened','incident_unlock') then interval '5 minutes' else interval '15 minutes' end
  from madzone.game_starters s
  join madzone.game_telegram_preferences p on p.game_id = s.game_id and p.player_id = s.player_id and p.enabled
  join madzone.telegram_connections c on c.player_id = s.player_id and c.reachable
  where s.game_id = new.game_id and (new.team_id is null or new.team_id = s.team_id)
    and not exists (select 1 from madzone.game_disqualifications sanction
      where sanction.game_id = s.game_id and sanction.team_id = s.team_id)
  on conflict (audit_id,player_id) do nothing;
  return new;
end;
$$;
create trigger queue_telegram_game_event after insert on madzone.game_audit_events
for each row when (new.kind in ('start','pause','resume','finish','riddle_solved','stage_opened','team_finished','results_confirmed',
  'incident_unlock','incident_skip','incident_reinstate'))
execute function madzone.queue_telegram_game_event();

revoke all on function madzone.game_telegram_preference(uuid), madzone.queue_telegram_game_event(),
  public.set_game_telegram_preference(uuid,boolean) from public, anon, authenticated;
grant execute on function public.set_game_telegram_preference(uuid,boolean) to authenticated;

create function madzone.telegram_game_job_allowed(p_job bigint) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from madzone.telegram_notice_jobs j
    join madzone.games g on g.id = j.game_id and g.published and g.moderated_at is null
    join madzone.game_starters s on s.game_id = j.game_id and s.player_id = j.player_id
    left join madzone.game_telegram_preferences p on p.game_id = j.game_id and p.player_id = j.player_id
    left join madzone.game_audit_events a on a.id = j.audit_id
    left join madzone.room_progress progress on progress.game_id = s.game_id and progress.team_id = s.team_id
    where j.id = p_job and j.expires_at > statement_timestamp()
      and coalesce(p.enabled, j.audit_id is null)
      and (j.audit_id is null or p.updated_at <= a.occurred_at)
      and (a.kind not in ('riddle_solved','stage_opened') or a.kind is null or
        (progress.stage_position = a.stage_position and progress.finished_at is null and exists (
          select 1 from madzone.game_clock(j.game_id, statement_timestamp()) clock where clock.phase in ('active','paused')
        )))
      and (j.audit_id is null or not exists (
        select 1 from madzone.game_disqualifications sanction
        where sanction.game_id = s.game_id and sanction.team_id = s.team_id
      ))
  );
$$;

create function public.can_send_telegram_notice(job bigint, lease uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from madzone.telegram_notice_jobs j
    join madzone.telegram_connections c on c.player_id = j.player_id and c.chat_id = j.chat_id and c.reachable
    where j.id = job and j.lease_id = lease and j.status = 'sending' and j.lease_until > statement_timestamp()
      and madzone.telegram_game_job_allowed(j.id)
  );
$$;

revoke all on function madzone.telegram_game_job_allowed(bigint), public.can_send_telegram_notice(bigint,uuid)
from public, anon, authenticated;
grant execute on function public.can_send_telegram_notice(bigint,uuid) to service_role;

create or replace function madzone.dispatch_game_notice(p_game uuid, p_version integer, p_request uuid,
  p_message text, p_kind text, p_team uuid, p_stage integer, p_telegram boolean) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  previous madzone.game_operation_log;
  outcome text;
  send_until timestamptz;
begin
  perform madzone.require_player_profile();
  if p_request is null or p_telegram is null then return 'invalid'; end if;
  if not madzone.is_game_operator(p_game) then return 'forbidden'; end if;
  perform 1 from madzone.game_routes where game_id = p_game for update;
  if not found then return 'unavailable'; end if;
  perform 1 from madzone.game_operators where game_id = p_game and user_id = actor for key share;
  if not found then return 'forbidden'; end if;

  select * into previous from madzone.game_operation_log where game_id = p_game and request_id = p_request;
  if found then
    return case when previous.actor_id = actor and previous.message = btrim(p_message, E' \t\r\n')
      and previous.notice_kind = p_kind and previous.audience_team is not distinct from p_team
      and previous.audience_stage is not distinct from p_stage then 'ok' else 'invalid' end;
  end if;
  outcome := madzone.operate_game_for_audience(p_game, 'announce', p_version, p_message, p_team, p_stage, p_kind);
  if outcome <> 'ok' then return outcome; end if;
  update madzone.game_operation_log set request_id = p_request where game_id = p_game and version = p_version + 1
  returning performed_at + interval '15 minutes' into strict send_until;
  if p_telegram then
    insert into madzone.telegram_notice_jobs (game_id, version, player_id, chat_id, status, expires_at)
    select p_game, p_version + 1, s.player_id, c.chat_id,
      case when c.reachable then 'pending' else 'unavailable' end, send_until
    from madzone.game_starters s
    left join madzone.telegram_connections c on c.player_id = s.player_id
    left join madzone.room_progress p on p.game_id = s.game_id and p.team_id = s.team_id
    where s.game_id = p_game and not exists (
      select 1 from madzone.game_telegram_preferences preference
      where preference.game_id = s.game_id and preference.player_id = s.player_id and not preference.enabled
    ) and (p_team is null or s.team_id = p_team)
      and (p_stage is null or (p.finished_at is null and p_stage = coalesce(p.stage_position,
        (select min(stage.position) from madzone.game_stages stage where stage.game_id = p_game))))
      and (p_team is not null or not exists (
        select 1 from madzone.game_disqualifications d where d.game_id = s.game_id and d.team_id = s.team_id
      ));
  end if;
  return 'ok';
end;
$$;

create or replace function madzone.claim_telegram_notice_jobs(p_limit integer)
returns table (job text, lease uuid, chat text, game uuid, message text, kind text)
language plpgsql security definer set search_path = ''
as $$
begin
  -- If the worker crashed after starting a send, the provider may have accepted it.
  update madzone.telegram_notice_jobs set status = 'uncertain', lease_id = null, lease_until = null
    where status = 'sending' and lease_until <= statement_timestamp();
  update madzone.telegram_notice_jobs set status = 'expired' where status = 'pending' and expires_at <= statement_timestamp();
  update madzone.telegram_notice_jobs j set status = 'expired'
    from madzone.game_operation_log l, madzone.game_starters s
    where j.status = 'pending' and j.due_at <= statement_timestamp() and l.game_id = j.game_id and l.version = j.version
      and s.game_id = j.game_id and s.player_id = j.player_id
      and ((l.audience_team is null and exists (
        select 1 from madzone.game_disqualifications d where d.game_id = s.game_id and d.team_id = s.team_id
      )) or (l.audience_stage is not null and exists (
        select 1 from madzone.room_progress p where p.game_id = s.game_id and p.team_id = s.team_id
          and (p.finished_at is not null or p.stage_position <> l.audience_stage)
      )));
  update madzone.telegram_notice_jobs j set status = 'unavailable'
    where status = 'pending' and j.due_at <= statement_timestamp() and not exists (
      select 1 from madzone.telegram_connections c where c.player_id = j.player_id and c.chat_id = j.chat_id and c.reachable
    );
  update madzone.telegram_notice_jobs j set status = 'cancelled'
    where j.status = 'pending' and j.due_at <= statement_timestamp() and not madzone.telegram_game_job_allowed(j.id);
  return query
  with eligible as (
    select j.id from madzone.telegram_notice_jobs j
    where j.status = 'pending' and j.due_at <= statement_timestamp()
    order by j.due_at, j.id limit greatest(1, least(coalesce(p_limit, 12), 20)) for update skip locked
  ), claimed as (
    update madzone.telegram_notice_jobs j set status = 'sending', attempts = j.attempts + 1,
      lease_id = gen_random_uuid(), lease_until = statement_timestamp() + interval '1 minute'
    from eligible where j.id = eligible.id
    returning j.*
  )
  select c.id::text, c.lease_id, c.chat_id::text, c.game_id, coalesce(l.message, g.title),
    coalesce(l.notice_kind, case when a.kind = 'incident_unlock' or (a.kind = 'stage_opened' and exists (
      select 1 from madzone.game_stage_points p where p.game_id = c.game_id
        and p.stage_position = a.stage_position and p.riddle is null
    )) then 'riddle_solved' else a.kind end)
  from claimed c join madzone.games g on g.id = c.game_id
  left join madzone.game_operation_log l on l.game_id = c.game_id and l.version = c.version
  left join madzone.game_audit_events a on a.id = c.audit_id;
end;
$$;

create or replace function madzone.finish_telegram_notice_job(p_job bigint, p_lease uuid, p_outcome text, p_delay integer)
returns boolean language sql security definer set search_path = ''
as $$
  with saved as (
    update madzone.telegram_notice_jobs j set
      status = case when p_outcome = 'retry' then case when j.attempts < 5 then 'pending' else 'failed' end else p_outcome end,
      lease_id = null, lease_until = null,
      due_at = statement_timestamp() + make_interval(secs => greatest(10, least(coalesce(p_delay, 30), 900)))
    where j.id = p_job and j.status = 'sending' and j.lease_id = p_lease
      and p_outcome in ('sent','unavailable','failed','uncertain','retry','cancelled') returning 1
  )
  select exists (select 1 from saved);
$$;

create or replace function madzone.game_room(p_game uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when room.snapshot is null then null else madzone.game_room_route_extras(
    p_game, member.team_id, madzone.game_room_stage_completion(
    p_game, member.team_id, madzone.game_room_route_content(p_game, room.snapshot), clock.started_at, clock.effective_at
  ), clock.started_at, clock.effective_at, case when sanction.team_id is null then clock.phase else 'stopped' end
  ) ||
    jsonb_build_object('runPhase', clock.phase, 'timeAdjustment', coalesce(adjustment.seconds, 0), 'incident', notice.payload, 'telegramNotice', madzone.game_telegram_preference(p_game))
    || case when sanction.team_id is not null then
      jsonb_build_object('phase', 'disqualified', 'stage', null, 'disqualificationReason', sanction.reason)
      else '{}'::jsonb end end
  from madzone.game_starters member
  cross join lateral (select madzone.game_room_before_incidents(p_game) as snapshot) room
  join lateral madzone.game_clock(p_game, statement_timestamp()) clock on true
  left join madzone.game_disqualifications sanction on sanction.game_id = member.game_id and sanction.team_id = member.team_id
  left join madzone.game_time_adjustments adjustment on adjustment.game_id = member.game_id and adjustment.team_id = member.team_id
  left join lateral (
    select jsonb_build_object('kind', a.kind, 'stage', a.stage_position, 'reason', a.message) payload
    from madzone.game_audit_events a
    where a.game_id = member.game_id and ((a.team_id = member.team_id and a.kind in ('incident_unlock', 'incident_skip', 'incident_reinstate'))
      or (a.team_id is null and a.kind = 'incident_skip'))
    order by a.occurred_at desc, a.id desc limit 1
  ) notice on true
  where member.game_id = p_game and member.player_id = (select auth.uid());
$$;
