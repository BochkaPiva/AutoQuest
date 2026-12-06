alter table madzone.game_routes add column manual_start boolean not null default false;

create table madzone.game_operators (
  game_id uuid references madzone.games (id) on delete cascade,
  user_id uuid references auth.users (id) on delete cascade,
  primary key (game_id, user_id)
);
create index game_operators_user_idx on madzone.game_operators (user_id);

create table madzone.game_run_control (
  game_id uuid primary key references madzone.game_routes (game_id) on delete cascade,
  started_at timestamptz not null,
  paused_at timestamptz,
  ended_at timestamptz,
  paused_for interval not null default interval '0',
  version integer not null check (version > 0),
  check (paused_at is null or ended_at is null)
);

create table madzone.game_operation_log (
  game_id uuid references madzone.game_run_control (game_id) on delete cascade,
  version integer,
  actor_id uuid references auth.users (id) on delete set null,
  action text not null check (action in ('start', 'pause', 'resume', 'finish', 'announce')),
  message text check (char_length(btrim(message)) between 1 and 500),
  performed_at timestamptz not null,
  primary key (game_id, version),
  check ((action = 'announce') = (message is not null))
);
create index game_operation_log_actor_idx on madzone.game_operation_log (actor_id);
create index game_operation_notices_idx on madzone.game_operation_log (game_id, version desc) where action = 'announce';

alter table madzone.game_operators enable row level security;
alter table madzone.game_run_control enable row level security;
alter table madzone.game_operation_log enable row level security;
revoke all on madzone.game_operators, madzone.game_run_control, madzone.game_operation_log from public, anon, authenticated;

-- effective_at is the game clock with all paused time removed.
create function madzone.game_clock(p_game uuid, p_at timestamptz)
returns table (phase text, started_at timestamptz, effective_at timestamptz, deadline timestamptz,
  paused_for interval, remaining_seconds integer, version integer)
language sql stable set search_path = ''
as $$
  with settings as (
    select coalesce(c.started_at, case when not r.manual_start then g.starts_at end) as started,
      c.paused_at, c.ended_at, coalesce(c.paused_for, interval '0') as pauses,
      coalesce(c.version, 0) as version, make_interval(mins => r.duration_minutes) as duration
    from madzone.games g
    join madzone.game_routes r on r.game_id = g.id
    left join madzone.game_run_control c on c.game_id = g.id
    where g.id = p_game and g.published
  ),
  clock as (
    select settings.*, least(p_at, paused_at, ended_at) - pauses as effective_time
    from settings
  )
  select case when started is null or p_at < started then 'waiting'
      when ended_at is not null then 'stopped'
      when paused_at is not null then 'paused'
      when effective_time >= started + duration then 'expired'
      else 'active' end,
    started, effective_time, started + duration + pauses, pauses,
    case when started is null or p_at < started then extract(epoch from duration)::integer
      else greatest(0, ceil(extract(epoch from (started + duration - effective_time))))::integer end, version
  from clock;
$$;

create function madzone.is_game_operator(p_game uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (select 1 from madzone.game_operators
    where game_id = p_game and user_id = (select auth.uid()));
$$;

create function madzone.operator_games() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'title', g.title, 'city', city.name,
    'startsAt', g.starts_at, 'timeZone', city.time_zone) order by g.starts_at desc), '[]'::jsonb)
  from madzone.game_operators member
  join madzone.games g on g.id = member.game_id
  join madzone.cities city on city.slug = g.city_slug
  where member.user_id = (select auth.uid());
$$;

create function madzone.game_operation_workspace(p_game uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  with event as (
    select g.id, g.title, g.registration_closes_at, city.name as city, city.time_zone,
      coalesce(k.phase, 'unavailable') as phase, coalesce(k.version, 0) as version, k.remaining_seconds
    from madzone.games g join madzone.cities city on city.slug = g.city_slug
    left join lateral madzone.game_clock(g.id, statement_timestamp()) k on true
    where g.id = p_game and madzone.is_game_operator(p_game)
  ),
  teams as (
    select t.id, t.name,
      count(*)::integer as players,
      count(*) filter (where member.is_guest)::integer as guests,
      p.finished_at is not null as finished,
      (select count(*) from madzone.game_stages s where s.game_id = e.id
        and (p.finished_at is not null or s.position < p.stage_position)) as completed,
      (select count(*) from madzone.room_finds f where f.game_id = e.id and f.team_id = t.id) as finds
    from event e join madzone.game_starters member on member.game_id = e.id
    join madzone.teams t on t.id = member.team_id
    left join madzone.room_progress p on p.game_id = e.id and p.team_id = t.id
    group by t.id, e.id, p.finished_at, p.stage_position
  )
  select jsonb_build_object(
    'title', e.title, 'city', e.city, 'timeZone', e.time_zone, 'phase', e.phase, 'version', e.version,
    'remainingSeconds', e.remaining_seconds, 'registrationOpen', e.registration_closes_at > now(),
    'stageCount', (select count(*) from madzone.game_stages s where s.game_id = e.id),
    'teams', coalesce((select jsonb_agg(to_jsonb(t) order by t.finished desc, t.completed desc, t.finds desc, t.name) from teams t), '[]'::jsonb),
    'history', coalesce((
      select jsonb_agg(to_jsonb(entry) order by entry.version desc)
      from (
        select log.version, log.action, log.message, log.performed_at as "at", p.nickname as actor
        from madzone.game_operation_log log left join public.profiles p on p.id = log.actor_id
        where log.game_id = e.id order by log.version desc limit 12
      ) entry
    ), '[]'::jsonb)
  )
  from event e;
$$;

create function madzone.operate_game(p_game uuid, p_action text, p_version integer, p_message text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  event madzone.games;
  run madzone.game_run_control;
  clock record;
  acted_at timestamptz;
  message_text text;
begin
  if actor is null or not madzone.is_game_operator(p_game) then return 'forbidden'; end if;
  if p_action is null or p_action not in ('start', 'pause', 'resume', 'finish', 'announce') then return 'invalid'; end if;
  perform 1 from madzone.game_routes where game_id = p_game for update;
  if not found then return 'unavailable'; end if;
  -- Taking a lock on the assignment makes revocation ordered with in-flight commands.
  perform 1 from madzone.game_operators where game_id = p_game and user_id = actor for key share;
  if not found then return 'forbidden'; end if;
  select * into event from madzone.games where id = p_game and published for share;
  if not found then return 'unavailable'; end if;

  acted_at := clock_timestamp();
  select * into clock from madzone.game_clock(p_game, acted_at);
  if p_version is distinct from clock.version then return 'stale'; end if;

  select * into run from madzone.game_run_control where game_id = p_game;
  if not found then
    run.game_id := p_game;
    run.started_at := clock.started_at;
    run.paused_for := interval '0';
  end if;
  run.version := clock.version + 1;

  case p_action
    when 'start' then
      if clock.phase <> 'waiting' then return 'invalid_state'; end if;
      if event.registration_closes_at > acted_at then return 'registration_open'; end if;
      if not exists (select 1 from madzone.game_starters where game_id = p_game) then return 'no_teams'; end if;
      if not exists (select 1 from madzone.game_stages where game_id = p_game) or exists (
        select 1 from madzone.game_stages s where s.game_id = p_game and not exists (
          select 1 from madzone.game_codes c where c.game_id = s.game_id and c.stage_position = s.position and not c.is_bonus
        )
      ) then return 'incomplete_route'; end if;
      run.started_at := acted_at;
    when 'pause' then
      if clock.phase <> 'active' then return 'invalid_state'; end if;
      run.paused_at := acted_at;
    when 'resume' then
      if clock.phase <> 'paused' then return 'invalid_state'; end if;
      run.paused_for := run.paused_for + (acted_at - run.paused_at);
      run.paused_at := null;
    when 'finish' then
      if clock.phase not in ('active', 'paused') then return 'invalid_state'; end if;
      if run.paused_at is not null then run.paused_for := run.paused_for + (acted_at - run.paused_at); end if;
      run.paused_at := null;
      run.ended_at := acted_at;
    when 'announce' then
      if clock.phase not in ('active', 'paused') then return 'invalid_state'; end if;
      message_text := btrim(p_message, E' \t\r\n');
      if message_text is null or char_length(message_text) not between 1 and 500 then return 'invalid_message'; end if;
  end case;

  insert into madzone.game_run_control (game_id, started_at, paused_at, ended_at, paused_for, version)
    values (p_game, run.started_at, run.paused_at, run.ended_at, run.paused_for, run.version)
  on conflict (game_id) do update set started_at = excluded.started_at, paused_at = excluded.paused_at,
    ended_at = excluded.ended_at, paused_for = excluded.paused_for, version = excluded.version;
  insert into madzone.game_operation_log (game_id, version, actor_id, action, message, performed_at)
    values (p_game, run.version, actor, p_action, message_text, acted_at);
  return 'ok';
end;
$$;

create function public.operator_games() returns jsonb language sql stable set search_path = ''
as $$ select madzone.operator_games(); $$;
create function public.game_operation_workspace(game uuid) returns jsonb language sql stable set search_path = ''
as $$ select madzone.game_operation_workspace(game); $$;
create function public.operate_game(game uuid, action text, version integer, message text default null)
returns text language sql set search_path = ''
as $$ select madzone.operate_game(game, action, version, message); $$;

revoke execute on function madzone.game_clock(uuid, timestamptz), madzone.is_game_operator(uuid),
  madzone.operator_games(), public.operator_games(), madzone.game_operation_workspace(uuid),
  public.game_operation_workspace(uuid), madzone.operate_game(uuid, text, integer, text),
  public.operate_game(uuid, text, integer, text) from public, anon, authenticated;
grant execute on function madzone.operator_games(), public.operator_games(), madzone.game_operation_workspace(uuid),
  public.game_operation_workspace(uuid), madzone.operate_game(uuid, text, integer, text),
  public.operate_game(uuid, text, integer, text) to authenticated;

create or replace function madzone.game_room(p_game uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  with room as (
    select g.id, g.title, g.starts_at, clock.deadline, clock.phase as run_phase,
      clock.effective_at, clock.paused_for, clock.remaining_seconds,
      t.id as team_id, t.name as team_name, p.finished_at, coalesce(p.revision, 0) + clock.version as revision,
      coalesce(p.stage_started_at, clock.started_at) as stage_started_at,
      coalesce(p.stage_position, (select min(s.position) from madzone.game_stages s where s.game_id = g.id)) as stage_position
    from madzone.game_starters member
    join madzone.games g on g.id = member.game_id and g.published
    join lateral madzone.game_clock(g.id, statement_timestamp()) clock on true
    join madzone.teams t on t.id = member.team_id
    left join madzone.room_progress p on p.game_id = g.id and p.team_id = t.id
    where member.game_id = p_game and member.player_id = (select auth.uid())
  ),
  state as (
    select room.*,
      case when finished_at is not null then 'finished' else run_phase end as phase
    from room where stage_position is not null
  ),
  finds as (
    select f.found_at, f.player_id, p.nickname, c.stage_position, c.is_bonus
    from state r
    join madzone.room_finds f on f.game_id = r.id and f.team_id = r.team_id
    join madzone.game_codes c on c.game_id = f.game_id and c.code = f.code
    left join public.profiles p on p.id = f.player_id
  )
  select jsonb_build_object(
    'title', r.title, 'teamName', r.team_name, 'phase', r.phase, 'revision', r.revision,
    'serverNow', floor(extract(epoch from statement_timestamp()) * 1000),
    'startsAt', r.starts_at, 'deadline', r.deadline, 'remainingSeconds', r.remaining_seconds,
    'announcements', coalesce((
      select jsonb_agg(to_jsonb(notice) order by notice.version desc) from (
        select version, message, performed_at as "at" from madzone.game_operation_log log
        where log.game_id = r.id and log.action = 'announce' order by version desc limit 5
      ) notice
    ), '[]'::jsonb),
    'stageCount', (select count(*) from madzone.game_stages s where s.game_id = r.id),
    'completed', (select count(*) from madzone.game_stages s where s.game_id = r.id
      and (r.phase = 'finished' or s.position < r.stage_position)),
    'found', (select count(*) from finds where not is_bonus),
    'bonuses', (select count(*) from finds where is_bonus),
    'lastFind', (select jsonb_build_object('nickname', f.nickname, 'isBonus', f.is_bonus)
      from finds f order by f.found_at desc limit 1),
    'contribution', case when r.phase in ('finished', 'expired', 'stopped') then coalesce((
      select jsonb_agg(to_jsonb(player) order by player.codes desc, player.nickname)
      from (
        select coalesce(f.nickname, 'Участник') as nickname,
          count(*) filter (where not f.is_bonus) as codes, count(*) filter (where f.is_bonus) as bonuses
        from finds f group by f.player_id, f.nickname
      ) player
    ), '[]'::jsonb) end,
    'stage', case when r.phase in ('active', 'paused') then jsonb_build_object(
      'position', s.position, 'title', s.title, 'task', s.task, 'photo', s.photo,
      'required', (select count(*) from madzone.game_codes c
        where c.game_id = r.id and c.stage_position = s.position and not c.is_bonus),
      'found', (select count(*) from finds f where f.stage_position = s.position and not f.is_bonus),
      'bonusTotal', (select count(*) from madzone.game_codes c
        where c.game_id = r.id and c.stage_position = s.position and c.is_bonus),
      'bonusFound', (select count(*) from finds f where f.stage_position = s.position and f.is_bonus),
      'hintAt', case when s.hint is not null then r.stage_started_at + make_interval(secs => s.hint_delay_seconds) + r.paused_for end,
      'hintRemaining', case when s.hint is not null then greatest(0, ceil(extract(epoch from
        (r.stage_started_at + make_interval(secs => s.hint_delay_seconds) - r.effective_at))))::integer end,
      'hint', case when r.effective_at >= r.stage_started_at + make_interval(secs => s.hint_delay_seconds)
        then s.hint end
    ) end
  )
  from state r join madzone.game_stages s on s.game_id = r.id and s.position = r.stage_position;
$$;

create or replace function madzone.submit_game_room_code(p_game uuid, p_stage integer, p_code text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  actor_team uuid;
  clock record;
  checked_at timestamptz;
  progress madzone.room_progress;
  found_code madzone.game_codes;
  first_stage smallint;
  next_stage smallint;
  attempt_count integer;
  normalized text := upper(btrim(p_code));
begin
  select s.team_id into actor_team
  from madzone.game_starters s
  join madzone.games g on g.id = s.game_id and g.published
  where s.game_id = p_game and s.player_id = actor;
  if actor_team is null then return 'forbidden'; end if;
  if normalized is null or normalized !~ '^[A-Z0-9]{5}$' then return 'format'; end if;
  -- Operators take the exclusive lock on this same row before changing the clock.
  perform 1 from madzone.game_routes where game_id = p_game for share;
  if not found then return 'forbidden'; end if;
  select * into clock from madzone.game_clock(p_game, clock_timestamp());
  if not found then return 'forbidden'; end if;
  if clock.phase = 'waiting' then return 'waiting'; end if;

  select min(s.position) into first_stage from madzone.game_stages s where s.game_id = p_game;
  if first_stage is null then return 'forbidden'; end if;

  insert into madzone.room_attempt_limits as quota (game_id, player_id, window_started_at, attempts)
    values (p_game, actor, clock_timestamp(), 1)
  on conflict (game_id, player_id) do update set
    attempts = case when quota.window_started_at <= excluded.window_started_at - interval '10 seconds'
      then 1 else least(quota.attempts + 1, 9) end,
    window_started_at = case when quota.window_started_at <= excluded.window_started_at - interval '10 seconds'
      then excluded.window_started_at else quota.window_started_at end
  returning attempts into attempt_count;
  if attempt_count > 8 then return 'rate_limited'; end if;

  insert into madzone.room_progress (game_id, team_id, stage_position, stage_started_at)
    values (p_game, actor_team, first_stage, clock.started_at) on conflict (game_id, team_id) do nothing;
  select * into progress from madzone.room_progress p
    where p.game_id = p_game and p.team_id = actor_team for update;
  checked_at := clock_timestamp();

  -- Recognize a late replay even if the first request closed the stage or the game.
  if exists (select 1 from madzone.room_finds f
      where f.game_id = p_game and f.team_id = actor_team and f.code = normalized) then return 'duplicate'; end if;
  select * into clock from madzone.game_clock(p_game, checked_at);
  if not found then return 'forbidden'; end if;
  if progress.finished_at is not null or clock.phase in ('expired', 'stopped') then return 'ended'; end if;
  if clock.phase = 'paused' then return 'paused'; end if;
  if p_stage is distinct from progress.stage_position then return 'stage_changed'; end if;
  select * into found_code from madzone.game_codes c
    where c.game_id = p_game and c.stage_position = progress.stage_position and c.code = normalized;
  if not found then return 'incorrect'; end if;

  insert into madzone.room_finds (game_id, team_id, code, player_id, found_at)
    values (p_game, actor_team, normalized, actor, checked_at);

  if not found_code.is_bonus and not exists (
    select 1 from madzone.game_codes c
    where c.game_id = p_game and c.stage_position = progress.stage_position and not c.is_bonus
      and not exists (select 1 from madzone.room_finds f
        where f.game_id = c.game_id and f.team_id = actor_team and f.code = c.code)
  ) then
    select min(s.position) into next_stage from madzone.game_stages s
      where s.game_id = p_game and s.position > progress.stage_position;
    update madzone.room_progress p set
      stage_position = coalesce(next_stage, p.stage_position), stage_started_at = clock.effective_at,
      finished_at = case when next_stage is null then checked_at end, revision = p.revision + 1
      where p.game_id = p_game and p.team_id = actor_team;
  else
    update madzone.room_progress p set revision = p.revision + 1
      where p.game_id = p_game and p.team_id = actor_team;
  end if;
  return case when found_code.is_bonus then 'bonus' else 'accepted' end;
end;
$$;

create or replace function public.submit_game_room_code(game uuid, stage integer, code text) returns jsonb
language plpgsql set search_path = ''
as $$
declare
  verdict text := madzone.submit_game_room_code(game, stage, code);
begin
  return jsonb_build_object('result', verdict, 'room',
    case when verdict in ('accepted', 'bonus', 'duplicate', 'stage_changed', 'ended', 'paused')
      then madzone.game_room(game) end);
end;
$$;

create or replace function madzone.game_catalog(city text, since timestamptz, game uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(to_jsonb(announcement) order by announcement."startsAt", announcement.id), '[]'::jsonb)
  from (
    select g.id, g.title, g.summary, g.ranked, g.starts_at as "startsAt",
      g.registration_closes_at as "registrationClosesAt", g.registration_closes_at > now() as "registrationOpen",
      g.min_players as "minPlayers", g.max_players as "maxPlayers",
      r.game_id is not null as "hasRoom",
      case when clock.phase in ('active', 'paused') then 'live'
        when clock.phase in ('stopped', 'expired') then 'finished'
        when g.starts_at > now() or clock.phase = 'waiting' then 'upcoming'
        else 'finished' end as phase,
      jsonb_build_object('slug', c.slug, 'name', c.name, 'timeZone', c.time_zone) as city,
      case when g.meeting_point is not null then
        jsonb_build_object('label', g.meeting_point, 'lat', g.meeting_lat, 'lng', g.meeting_lng)
      end as "meetingPoint"
    from madzone.games g
    join madzone.cities c on c.slug = g.city_slug
    left join madzone.game_routes r on r.game_id = g.id
    left join lateral madzone.game_clock(g.id, now()) clock on true
    where g.published and (city is null or g.city_slug = city)
      and ((game is not null and g.id = game) or (game is null and (
        g.starts_at >= coalesce(since, now())
        or (since is null and (
          clock.phase in ('waiting', 'active', 'paused')
          or (clock.phase in ('stopped', 'expired') and clock.started_at >= now() - interval '24 hours')
        ))
      )))
    order by g.starts_at, g.id
    limit 100
  ) announcement;
$$;
