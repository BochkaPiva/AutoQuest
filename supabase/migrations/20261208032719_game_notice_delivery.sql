alter table madzone.game_operation_log add column request_id uuid;
create unique index game_operation_notice_request_idx on madzone.game_operation_log (game_id, request_id)
  where request_id is not null;

create table madzone.telegram_notice_jobs (
  id bigint generated always as identity primary key,
  game_id uuid not null,
  version integer not null,
  player_id uuid not null references public.profiles(id) on delete cascade,
  chat_id bigint,
  status text not null check (status in ('pending','sending','sent','unavailable','failed','uncertain','expired')),
  attempts smallint not null default 0,
  due_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  lease_id uuid,
  lease_until timestamptz,
  foreign key (game_id, version) references madzone.game_operation_log(game_id, version) on delete cascade,
  unique (game_id, version, player_id)
);
create index telegram_notice_jobs_due_idx on madzone.telegram_notice_jobs (due_at, id) where status = 'pending';
create index telegram_notice_jobs_lease_idx on madzone.telegram_notice_jobs (lease_until) where status = 'sending';
create index telegram_notice_jobs_player_idx on madzone.telegram_notice_jobs (player_id);
alter table madzone.telegram_notice_jobs enable row level security;
revoke all on madzone.telegram_notice_jobs from public, anon, authenticated;

create function madzone.dispatch_game_notice(p_game uuid, p_version integer, p_request uuid,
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
    where s.game_id = p_game and (p_team is null or s.team_id = p_team)
      and (p_stage is null or (p.finished_at is null and p_stage = coalesce(p.stage_position,
        (select min(stage.position) from madzone.game_stages stage where stage.game_id = p_game))))
      and (p_team is not null or not exists (
        select 1 from madzone.game_disqualifications d where d.game_id = s.game_id and d.team_id = s.team_id
      ));
  end if;
  return 'ok';
end;
$$;

create function public.dispatch_game_notice(game uuid, version integer, request_id uuid, message text, kind text,
  team uuid default null, stage integer default null, telegram boolean default false) returns text
language sql set search_path = ''
as $$ select madzone.dispatch_game_notice(game, version, request_id, message, kind, team, stage, telegram); $$;

create function public.claim_telegram_notice_jobs(batch_size integer default 12)
returns table (job text, lease uuid, chat text, game uuid, message text, kind text)
language plpgsql security invoker set search_path = ''
as $$ begin
  return query select * from madzone.claim_telegram_notice_jobs(batch_size);
end; $$;

create function madzone.claim_telegram_notice_jobs(p_limit integer)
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
  select c.id::text, c.lease_id, c.chat_id::text, c.game_id, l.message, l.notice_kind
  from claimed c join madzone.game_operation_log l on l.game_id = c.game_id and l.version = c.version;
end;
$$;

create function madzone.finish_telegram_notice_job(p_job bigint, p_lease uuid, p_outcome text, p_delay integer)
returns boolean language sql security definer set search_path = ''
as $$
  with saved as (
    update madzone.telegram_notice_jobs j set
      status = case when p_outcome = 'retry' then case when j.attempts < 5 then 'pending' else 'failed' end else p_outcome end,
      lease_id = null, lease_until = null,
      due_at = statement_timestamp() + make_interval(secs => greatest(10, least(coalesce(p_delay, 30), 900)))
    where j.id = p_job and j.status = 'sending' and j.lease_id = p_lease
      and p_outcome in ('sent','unavailable','failed','uncertain','retry') returning 1
  )
  select exists (select 1 from saved);
$$;

create function public.finish_telegram_notice_job(job bigint, lease uuid, outcome text, retry_delay integer default null)
returns boolean language sql set search_path = ''
as $$ select madzone.finish_telegram_notice_job(job, lease, outcome, retry_delay); $$;

create function madzone.game_telegram_delivery(p_game uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(row_data order by row_data."version" desc), '[]'::jsonb) from (
    select j.version, l.message, count(*) filter (where j.status in ('pending','sending')) as pending,
      count(*) filter (where j.status = 'sent') as sent,
      count(*) filter (where j.status = 'unavailable') as unavailable,
      count(*) filter (where j.status in ('failed','expired')) as failed,
      count(*) filter (where j.status = 'uncertain') as uncertain
    from madzone.telegram_notice_jobs j
    join madzone.game_operation_log l on l.game_id = j.game_id and l.version = j.version
    where j.game_id = p_game and madzone.is_game_operator(p_game)
    group by j.version, l.message order by j.version desc limit 5
  ) row_data;
$$;

create function public.game_telegram_delivery(game uuid) returns jsonb
language sql stable set search_path = '' as $$ select madzone.game_telegram_delivery(game); $$;

revoke execute on function madzone.dispatch_game_notice(uuid, integer, uuid, text, text, uuid, integer, boolean),
  public.dispatch_game_notice(uuid, integer, uuid, text, text, uuid, integer, boolean),
  madzone.game_telegram_delivery(uuid), public.game_telegram_delivery(uuid),
  madzone.claim_telegram_notice_jobs(integer), public.claim_telegram_notice_jobs(integer),
  madzone.finish_telegram_notice_job(bigint, uuid, text, integer), public.finish_telegram_notice_job(bigint, uuid, text, integer)
from public, anon, authenticated;
grant execute on function madzone.dispatch_game_notice(uuid, integer, uuid, text, text, uuid, integer, boolean),
  public.dispatch_game_notice(uuid, integer, uuid, text, text, uuid, integer, boolean),
  madzone.game_telegram_delivery(uuid), public.game_telegram_delivery(uuid) to authenticated;
grant execute on function madzone.claim_telegram_notice_jobs(integer), public.claim_telegram_notice_jobs(integer),
  madzone.finish_telegram_notice_job(bigint, uuid, text, integer), public.finish_telegram_notice_job(bigint, uuid, text, integer)
to service_role;
