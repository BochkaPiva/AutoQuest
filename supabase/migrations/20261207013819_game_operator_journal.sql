alter table madzone.game_operation_log
  add column audience_team uuid,
  add column audience_stage smallint,
  add column notice_kind text not null default 'hint' check (notice_kind in ('message', 'hint')),
  add check (num_nonnulls(audience_team, audience_stage) <= 1),
  add check (action = 'announce' or (audience_team is null and audience_stage is null and notice_kind = 'hint'));

create table madzone.game_audit_events (
  id bigint generated always as identity primary key,
  game_id uuid not null references madzone.games (id) on delete cascade,
  occurred_at timestamptz not null default clock_timestamp(),
  kind text not null check (kind in ('start', 'pause', 'resume', 'finish', 'announce', 'code_accepted',
    'code_bonus', 'code_incorrect', 'code_duplicate', 'code_stage_changed', 'code_paused', 'code_ended',
    'stage_opened', 'team_finished', 'roster_locked', 'hint_opened')),
  category text generated always as (
    case when left(kind, 5) = 'code_' then 'codes'
      when kind in ('stage_opened', 'team_finished', 'roster_locked') then 'teams' else 'system' end
  ) stored,
  team_id uuid,
  team_name text,
  actor_id uuid references auth.users (id) on delete set null,
  actor_nickname text,
  stage_position smallint,
  stage_title text,
  code text check (code is null or (kind in ('code_accepted', 'code_bonus') and code ~ '^[A-Z0-9]{5}$')),
  message text,
  notice_kind text,
  check ((team_id is null) = (team_name is null))
);
create index game_audit_recent_idx on madzone.game_audit_events (game_id, occurred_at desc, id desc);
create index game_audit_team_recent_idx on madzone.game_audit_events (game_id, team_id, occurred_at desc, id desc);
create index game_audit_category_idx on madzone.game_audit_events (game_id, category, occurred_at desc, id desc);
create index game_audit_actor_idx on madzone.game_audit_events (actor_id) where actor_id is not null;
create unique index game_audit_hint_once_idx on madzone.game_audit_events (game_id, team_id, stage_position, actor_id)
  where kind = 'hint_opened';
alter table madzone.game_audit_events enable row level security;
revoke all on madzone.game_audit_events from public, anon, authenticated;

-- Capture labels at write time so a nickname change does not rewrite a disputed play.
create function madzone.record_game_audit(p_game uuid, p_kind text, p_team uuid, p_actor uuid,
  p_stage integer, p_at timestamptz default clock_timestamp(), p_code text default null,
  p_message text default null, p_notice_kind text default null) returns void
language sql set search_path = ''
as $$
  insert into madzone.game_audit_events
    (game_id, kind, team_id, team_name, actor_id, actor_nickname, stage_position, stage_title,
      occurred_at, code, message, notice_kind)
  select p_game, p_kind, p_team, t.name, p_actor, player.nickname, s.position, s.title,
    p_at, p_code, p_message, p_notice_kind
  from (select 1) source
  left join madzone.teams t on t.id = p_team
  left join public.profiles player on player.id = p_actor
  left join madzone.game_stages s on s.game_id = p_game and s.position = p_stage
  on conflict (game_id, team_id, stage_position, actor_id) where kind = 'hint_opened' do nothing;
$$;

create function madzone.audit_code_find() returns trigger
language plpgsql set search_path = ''
as $$
declare matched_code madzone.game_codes;
begin
  select * into strict matched_code from madzone.game_codes c where c.game_id = new.game_id and c.code = new.code;
  perform madzone.record_game_audit(new.game_id, case when matched_code.is_bonus then 'code_bonus' else 'code_accepted' end,
    new.team_id, new.player_id, matched_code.stage_position, new.found_at, new.code);
  return new;
end;
$$;

create function madzone.audit_team_progress() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.finished_at is not null and old.finished_at is null then
    perform madzone.record_game_audit(new.game_id, 'team_finished', new.team_id, auth.uid(),
      new.stage_position, new.finished_at);
  elsif new.stage_position is distinct from old.stage_position then
    perform madzone.record_game_audit(new.game_id, 'stage_opened', new.team_id, auth.uid(), new.stage_position);
  end if;
  return new;
end;
$$;

create function madzone.audit_roster_lock() returns trigger
language plpgsql set search_path = ''
as $$
begin
  perform madzone.record_game_audit(new.game_id, 'roster_locked', new.team_id, auth.uid(), null, new.locked_at);
  return new;
end;
$$;

create function madzone.audit_operator_action() returns trigger
language plpgsql set search_path = ''
as $$
begin
  perform madzone.record_game_audit(new.game_id, new.action, new.audience_team, new.actor_id, new.audience_stage,
    new.performed_at, p_message => new.message, p_notice_kind => new.notice_kind);
  return new;
end;
$$;

create trigger audit_code_find after insert on madzone.room_finds
  for each row execute function madzone.audit_code_find();
create trigger audit_team_progress after update of stage_position, finished_at on madzone.room_progress
  for each row execute function madzone.audit_team_progress();
create trigger audit_roster_lock after update of locked_at on madzone.game_entries for each row
  when (old.locked_at is null and new.locked_at is not null) execute function madzone.audit_roster_lock();
create trigger audit_operator_action after insert on madzone.game_operation_log
  for each row execute function madzone.audit_operator_action();

-- Existing verifiable events keep their original timestamps.
insert into madzone.game_audit_events (game_id, occurred_at, kind, team_id, team_name, actor_id,
  actor_nickname, stage_position, stage_title, code)
select f.game_id, f.found_at, case when c.is_bonus then 'code_bonus' else 'code_accepted' end,
  f.team_id, t.name, f.player_id, p.nickname, s.position, s.title, f.code
from madzone.room_finds f join madzone.teams t on t.id = f.team_id
join madzone.game_codes c on c.game_id = f.game_id and c.code = f.code
join madzone.game_stages s on s.game_id = c.game_id and s.position = c.stage_position
left join public.profiles p on p.id = f.player_id;

insert into madzone.game_audit_events (game_id, occurred_at, kind, actor_id, actor_nickname, message, notice_kind)
select l.game_id, l.performed_at, l.action, l.actor_id, p.nickname, l.message, l.notice_kind
from madzone.game_operation_log l left join public.profiles p on p.id = l.actor_id;

insert into madzone.game_audit_events (game_id, occurred_at, kind, team_id, team_name)
select e.game_id, e.locked_at, 'roster_locked', e.team_id, t.name
from madzone.game_entries e join madzone.teams t on t.id = e.team_id where e.locked_at is not null;

create function madzone.game_audit_page(p_game uuid, p_category text, p_team uuid,
  p_before_at timestamptz, p_before_id bigint) returns jsonb
language sql stable security definer set search_path = ''
as $$
  with allowed as (select p_game as game_id where madzone.is_game_operator(p_game)),
  page as materialized (
    select e.* from allowed a join madzone.game_audit_events e on e.game_id = a.game_id
    where (p_category = 'all' or e.category = p_category)
      and (p_team is null or e.team_id = p_team)
      and (p_before_at is null or (e.occurred_at, e.id) < (p_before_at, p_before_id))
    order by e.occurred_at desc, e.id desc limit 31
  )
  select jsonb_build_object('hasMore', (select count(*) > 30 from page),
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id::text, 'at', e.occurred_at, 'kind', e.kind,
        'teamId', e.team_id, 'team', e.team_name, 'actor', e.actor_nickname,
        'stage', e.stage_position, 'location', e.stage_title, 'code', e.code,
        'message', e.message, 'noticeKind', e.notice_kind
      ) order by e.occurred_at desc, e.id desc)
      from (select * from page order by occurred_at desc, id desc limit 30) e
    ), '[]'::jsonb))
  from allowed;
$$;

create function public.game_audit_page(game uuid, category text default 'all', team uuid default null,
  before_at timestamptz default null, before_id bigint default null) returns jsonb
language sql stable set search_path = ''
as $$ select madzone.game_audit_page(game, category, team, before_at, before_id); $$;

create function madzone.open_game_room_hint(p_game uuid, p_stage integer) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  room jsonb;
  member madzone.game_starters;
begin
  select * into member from madzone.game_starters s where s.game_id = p_game and s.player_id = auth.uid();
  if not found then return false; end if;
  perform 1 from madzone.game_routes r where r.game_id = p_game for share;
  if not found then return false; end if;
  perform 1 from madzone.room_progress p where p.game_id = p_game and p.team_id = member.team_id for share;
  room := madzone.game_room(p_game);
  if (room->'stage'->>'position')::integer is distinct from p_stage or room->'stage'->>'hint' is null then
    return false;
  end if;
  perform madzone.record_game_audit(p_game, 'hint_opened', member.team_id, member.player_id, p_stage);
  return true;
end;
$$;

create function public.open_game_room_hint(game uuid, stage integer) returns boolean
language sql set search_path = ''
as $$ select madzone.open_game_room_hint(game, stage); $$;

revoke execute on function madzone.record_game_audit(uuid, text, uuid, uuid, integer, timestamptz, text, text, text),
  madzone.audit_code_find(), madzone.audit_team_progress(), madzone.audit_roster_lock(), madzone.audit_operator_action(),
  madzone.game_audit_page(uuid, text, uuid, timestamptz, bigint),
  public.game_audit_page(uuid, text, uuid, timestamptz, bigint), madzone.open_game_room_hint(uuid, integer),
  public.open_game_room_hint(uuid, integer) from public, anon, authenticated;
grant execute on function madzone.game_audit_page(uuid, text, uuid, timestamptz, bigint),
  public.game_audit_page(uuid, text, uuid, timestamptz, bigint), madzone.open_game_room_hint(uuid, integer),
  public.open_game_room_hint(uuid, integer) to authenticated;

create function madzone.operate_game_for_audience(p_game uuid, p_action text, p_version integer,
  p_message text, p_team uuid, p_stage integer, p_notice_kind text) returns text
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
  if p_action <> 'announce' and (p_team is not null or p_stage is not null or p_notice_kind is distinct from 'hint') then
    return 'invalid_audience';
  end if;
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
      if p_notice_kind is null or p_notice_kind not in ('message', 'hint') or num_nonnulls(p_team, p_stage) > 1
        or (p_team is not null and not exists (
          select 1 from madzone.game_starters s where s.game_id = p_game and s.team_id = p_team
        )) or (p_stage is not null and not exists (
          select 1 from madzone.game_stages s where s.game_id = p_game and s.position = p_stage
        )) then return 'invalid_audience'; end if;
      message_text := btrim(p_message, E' \t\r\n');
      if message_text is null or char_length(message_text) not between 1 and 500 then return 'invalid_message'; end if;
  end case;

  insert into madzone.game_run_control (game_id, started_at, paused_at, ended_at, paused_for, version)
    values (p_game, run.started_at, run.paused_at, run.ended_at, run.paused_for, run.version)
  on conflict (game_id) do update set started_at = excluded.started_at, paused_at = excluded.paused_at,
    ended_at = excluded.ended_at, paused_for = excluded.paused_for, version = excluded.version;
  insert into madzone.game_operation_log (game_id, version, actor_id, action, message, performed_at,
    audience_team, audience_stage, notice_kind)
    values (p_game, run.version, actor, p_action, message_text, acted_at, p_team, p_stage, p_notice_kind);
  return 'ok';
end;
$$;

create or replace function madzone.operate_game(p_game uuid, p_action text, p_version integer, p_message text) returns text
language sql security invoker set search_path = ''
as $$ select madzone.operate_game_for_audience(p_game, p_action, p_version, p_message, null, null, 'hint'); $$;

create function public.send_game_notice(game uuid, version integer, message text, kind text,
  team uuid default null, stage integer default null) returns text
language sql set search_path = ''
as $$ select madzone.operate_game_for_audience(game, 'announce', version, message, team, stage, kind); $$;

revoke execute on function madzone.operate_game_for_audience(uuid, text, integer, text, uuid, integer, text),
  public.send_game_notice(uuid, integer, text, text, uuid, integer) from public, anon, authenticated;
grant execute on function madzone.operate_game_for_audience(uuid, text, integer, text, uuid, integer, text),
  public.send_game_notice(uuid, integer, text, text, uuid, integer) to authenticated;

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
        select version, message, performed_at as "at", notice_kind as kind from madzone.game_operation_log log
        where log.game_id = r.id and log.action = 'announce'
          and (log.audience_team is null or log.audience_team = r.team_id)
          and (log.audience_stage is null or (log.audience_stage = r.stage_position
            and r.phase in ('active', 'paused')))
        order by version desc limit 5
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
      where f.game_id = p_game and f.team_id = actor_team and f.code = normalized) then
    perform madzone.record_game_audit(p_game, 'code_duplicate', actor_team, actor, progress.stage_position, checked_at);
    return 'duplicate';
  end if;
  select * into clock from madzone.game_clock(p_game, checked_at);
  if not found then return 'forbidden'; end if;
  if progress.finished_at is not null or clock.phase in ('expired', 'stopped') then
    perform madzone.record_game_audit(p_game, 'code_ended', actor_team, actor, progress.stage_position, checked_at);
    return 'ended';
  end if;
  if clock.phase = 'paused' then
    perform madzone.record_game_audit(p_game, 'code_paused', actor_team, actor, progress.stage_position, checked_at);
    return 'paused';
  end if;
  if p_stage is distinct from progress.stage_position then
    perform madzone.record_game_audit(p_game, 'code_stage_changed', actor_team, actor, progress.stage_position, checked_at);
    return 'stage_changed';
  end if;
  select * into found_code from madzone.game_codes c
    where c.game_id = p_game and c.stage_position = progress.stage_position and c.code = normalized;
  if not found then
    perform madzone.record_game_audit(p_game, 'code_incorrect', actor_team, actor, progress.stage_position, checked_at);
    return 'incorrect';
  end if;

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

create or replace function madzone.game_operation_workspace(p_game uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  with event as (
    select g.id, g.title, g.registration_closes_at, city.name as city, city.time_zone,
      coalesce(k.phase, 'unavailable') as phase, coalesce(k.version, 0) as version,
      k.remaining_seconds, k.started_at, k.effective_at
    from madzone.games g join madzone.cities city on city.slug = g.city_slug
    left join lateral madzone.game_clock(g.id, statement_timestamp()) k on true
    where g.id = p_game and madzone.is_game_operator(p_game)
  ), stages as (
    select s.position, s.title, row_number() over (order by s.position) as ordinal
    from event e join madzone.game_stages s on s.game_id = e.id
  ), rosters as (
    select t.id, t.name, count(*)::integer as players,
      count(*) filter (where member.is_guest)::integer as guests,
      jsonb_agg(jsonb_build_object('id', member.player_id, 'nickname', p.nickname,
        'guest', member.is_guest) order by member.is_guest, p.nickname, member.player_id) as roster
    from event e join madzone.game_starters member on member.game_id = e.id
    join madzone.teams t on t.id = member.team_id
    join public.profiles p on p.id = member.player_id
    group by t.id
  ), teams as (
    select t.*, p.finished_at is not null as finished, stage.position as "stagePosition",
      stage.title as "stageTitle", greatest(0, coalesce(floor(extract(epoch from
        e.effective_at - coalesce(p.stage_started_at, e.started_at)))::integer, 0)) as "stageSeconds",
      case when p.finished_at is not null then (select count(*) from stages)
        else coalesce(stage.ordinal - 1, 0) end as completed,
      counts.finds, counts."stageFinds", counts."stageRequired", activity.errors, activity.hints,
      activity."lastActivity"
    from event e cross join rosters t
    left join madzone.room_progress p on p.game_id = e.id and p.team_id = t.id
    left join stages stage on stage.position = coalesce(p.stage_position, (select min(position) from stages))
    cross join lateral (
      select
        (select count(*) from madzone.room_finds f where f.game_id = e.id and f.team_id = t.id) as finds,
        count(*) filter (where f.code is not null) as "stageFinds", count(*) as "stageRequired"
      from madzone.game_codes c
      left join madzone.room_finds f on f.game_id = c.game_id and f.code = c.code and f.team_id = t.id
      where c.game_id = e.id and c.stage_position = stage.position and not c.is_bonus
    ) counts
    cross join lateral (
      select count(*) filter (where a.kind = 'code_incorrect') as errors,
        count(distinct a.stage_position) filter (where a.kind = 'hint_opened') as hints,
        max(a.occurred_at) filter (where a.kind not in ('announce', 'roster_locked')) as "lastActivity"
      from madzone.game_audit_events a where a.game_id = e.id and a.team_id = t.id
    ) activity
  )
  select jsonb_build_object(
    'title', e.title, 'city', e.city, 'timeZone', e.time_zone, 'phase', e.phase, 'version', e.version,
    'remainingSeconds', e.remaining_seconds, 'registrationOpen', e.registration_closes_at > now(),
    'stageCount', (select count(*) from stages),
    'stages', coalesce((select jsonb_agg(jsonb_build_object('position', position, 'title', title)
      order by ordinal) from stages), '[]'::jsonb),
    'teams', coalesce((select jsonb_agg(to_jsonb(t) order by t.finished desc, t.completed desc, t.finds desc, t.name)
      from teams t), '[]'::jsonb),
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
