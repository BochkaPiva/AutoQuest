create function madzone.normalize_game_riddle_answer(p_answer text) returns text
language sql immutable strict set search_path = ''
as $$
  select replace(lower(btrim(regexp_replace(p_answer, '[[:space:]]+', ' ', 'g'))), 'ё', 'е');
$$;

create function madzone.game_riddle_answers_valid(p_answers text[]) returns boolean
language sql immutable strict set search_path = ''
as $$
  select cardinality(p_answers) between 1 and 10
    and (select count(*) = count(distinct madzone.normalize_game_riddle_answer(answer))
      and bool_and(char_length(answer) <= 120 and madzone.normalize_game_riddle_answer(answer) <> '')
    from unnest(p_answers) as answers(answer));
$$;

create table madzone.game_stage_points (
  game_id uuid,
  stage_position smallint,
  point_label text not null check (char_length(btrim(point_label)) between 1 and 220),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  riddle text check (char_length(btrim(riddle)) between 1 and 1500),
  riddle_answers text[] not null default '{}',
  primary key (game_id, stage_position),
  foreign key (game_id, stage_position) references madzone.game_stages (game_id, position) on delete cascade,
  check ((riddle is null and cardinality(riddle_answers) = 0)
    or (riddle is not null and madzone.game_riddle_answers_valid(riddle_answers)))
);

create table madzone.room_riddle_solves (
  game_id uuid,
  team_id uuid,
  stage_position smallint,
  player_id uuid references public.profiles (id) on delete set null,
  solved_at timestamptz not null,
  primary key (game_id, team_id, stage_position),
  foreign key (game_id, team_id) references madzone.game_entries (game_id, team_id) on delete cascade,
  foreign key (game_id, stage_position) references madzone.game_stage_points (game_id, stage_position) on delete cascade
);
create index room_riddle_solves_stage_idx on madzone.room_riddle_solves (game_id, stage_position);
create index room_riddle_solves_player_idx on madzone.room_riddle_solves (player_id);

alter table madzone.game_stage_points enable row level security;
alter table madzone.room_riddle_solves enable row level security;
revoke all on madzone.game_stage_points, madzone.room_riddle_solves from public, anon, authenticated;
revoke execute on function madzone.normalize_game_riddle_answer(text),
  madzone.game_riddle_answers_valid(text[]) from public, anon, authenticated;

alter table madzone.game_audit_events drop constraint game_audit_events_kind_check;
alter table madzone.game_audit_events add constraint game_audit_events_kind_check check (kind in (
  'start', 'pause', 'resume', 'finish', 'announce', 'code_accepted', 'code_bonus', 'code_incorrect',
  'code_duplicate', 'code_stage_changed', 'code_paused', 'code_ended', 'stage_opened', 'team_finished',
  'roster_locked', 'hint_opened', 'riddle_solved', 'riddle_incorrect', 'code_riddle_required'
));

-- Code and riddle submissions share a quota. Both take locks in the same order:
-- route, player quota, then crew progress.
create function madzone.take_room_attempt(p_game uuid, p_player uuid) returns boolean
language sql set search_path = ''
as $$
  insert into madzone.room_attempt_limits as quota (game_id, player_id, window_started_at, attempts)
    values (p_game, p_player, clock_timestamp(), 1)
  on conflict (game_id, player_id) do update set
    attempts = case when quota.window_started_at <= excluded.window_started_at - interval '10 seconds'
      then 1 else least(quota.attempts + 1, 9) end,
    window_started_at = case when quota.window_started_at <= excluded.window_started_at - interval '10 seconds'
      then excluded.window_started_at else quota.window_started_at end
  returning attempts <= 8;
$$;
revoke execute on function madzone.take_room_attempt(uuid, uuid) from public, anon, authenticated;

create function madzone.submit_game_room_riddle(p_game uuid, p_stage integer, p_answer text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  actor_team uuid;
  clock record;
  checked_at timestamptz;
  progress madzone.room_progress;
  point madzone.game_stage_points;
  first_stage smallint;
  normalized text;
begin
  perform madzone.require_player_profile();
  select s.team_id into actor_team
  from madzone.game_starters s
  join madzone.games g on g.id = s.game_id and g.published
  where s.game_id = p_game and s.player_id = actor;
  if actor_team is null then return 'forbidden'; end if;
  if p_answer is null or char_length(p_answer) > 120 then return 'format'; end if;
  normalized := madzone.normalize_game_riddle_answer(p_answer);
  if normalized = '' then return 'format'; end if;

  perform 1 from madzone.game_routes where game_id = p_game for share;
  if not found then return 'forbidden'; end if;
  select * into clock from madzone.game_clock(p_game, clock_timestamp());
  if not found then return 'forbidden'; end if;
  if clock.phase = 'waiting' then return 'waiting'; end if;
  if clock.phase = 'paused' then return 'paused'; end if;
  if clock.phase in ('expired', 'stopped') then return 'ended'; end if;

  select min(s.position) into first_stage from madzone.game_stages s where s.game_id = p_game;
  if first_stage is null then return 'forbidden'; end if;
  if not madzone.take_room_attempt(p_game, actor) then return 'rate_limited'; end if;

  insert into madzone.room_progress (game_id, team_id, stage_position, stage_started_at)
    values (p_game, actor_team, first_stage, clock.started_at) on conflict (game_id, team_id) do nothing;
  select * into progress from madzone.room_progress p
    where p.game_id = p_game and p.team_id = actor_team for update;
  checked_at := clock_timestamp();
  select * into clock from madzone.game_clock(p_game, checked_at);
  if not found then return 'forbidden'; end if;
  if progress.finished_at is not null or clock.phase in ('expired', 'stopped') then return 'ended'; end if;
  if p_stage is distinct from progress.stage_position then return 'stage_changed'; end if;

  select * into point from madzone.game_stage_points p
    where p.game_id = p_game and p.stage_position = p_stage and p.riddle is not null;
  if not found then return 'stage_changed'; end if;
  if exists (select 1 from madzone.room_riddle_solves s
      where s.game_id = p_game and s.team_id = actor_team and s.stage_position = p_stage) then
    return 'riddle_solved';
  end if;
  if not exists (select 1 from unnest(point.riddle_answers) as answers(answer)
      where madzone.normalize_game_riddle_answer(answer) = normalized) then
    perform madzone.record_game_audit(p_game, 'riddle_incorrect', actor_team, actor, p_stage, checked_at);
    return 'incorrect';
  end if;

  insert into madzone.room_riddle_solves (game_id, team_id, stage_position, player_id, solved_at)
    values (p_game, actor_team, p_stage, actor, checked_at);
  update madzone.room_progress set revision = revision + 1
    where game_id = p_game and team_id = actor_team;
  perform madzone.record_game_audit(p_game, 'riddle_solved', actor_team, actor, p_stage, checked_at);
  return 'point_opened';
end;
$$;

create function public.submit_game_room_riddle(game uuid, stage integer, answer text) returns jsonb
language plpgsql set search_path = ''
as $$
declare
  verdict text := madzone.submit_game_room_riddle(game, stage, answer);
begin
  return jsonb_build_object('result', verdict, 'room',
    case when verdict in ('point_opened', 'riddle_solved', 'stage_changed', 'ended', 'paused')
      then madzone.game_room(game) end);
end;
$$;

revoke execute on function madzone.submit_game_room_riddle(uuid, integer, text),
  public.submit_game_room_riddle(uuid, integer, text) from public, anon, authenticated;
grant execute on function madzone.submit_game_room_riddle(uuid, integer, text),
  public.submit_game_room_riddle(uuid, integer, text) to authenticated;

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
      'position', s.position,
      'title', case when gate.locked then 'Загадка этапа' else s.title end,
      'task', case when gate.locked then '' else s.task end,
      'photo', case when not gate.locked then s.photo end,
      'riddle', case when gate.locked then point.riddle end,
      'point', case when point.game_id is not null and not gate.locked
        then jsonb_build_object('label', point.point_label, 'lat', point.latitude, 'lng', point.longitude) end,
      'required', case when gate.locked then 0 else (select count(*) from madzone.game_codes c
        where c.game_id = r.id and c.stage_position = s.position and not c.is_bonus) end,
      'found', case when gate.locked then 0 else (select count(*) from finds f
        where f.stage_position = s.position and not f.is_bonus) end,
      'bonusTotal', case when gate.locked then 0 else (select count(*) from madzone.game_codes c
        where c.game_id = r.id and c.stage_position = s.position and c.is_bonus) end,
      'bonusFound', case when gate.locked then 0 else (select count(*) from finds f where f.stage_position = s.position and f.is_bonus) end,
      'hintAt', case when s.hint is not null then r.stage_started_at + make_interval(secs => s.hint_delay_seconds) + r.paused_for end,
      'hintRemaining', case when s.hint is not null then greatest(0, ceil(extract(epoch from
        (r.stage_started_at + make_interval(secs => s.hint_delay_seconds) - r.effective_at))))::integer end,
      'hint', case when r.effective_at >= r.stage_started_at + make_interval(secs => s.hint_delay_seconds)
        then s.hint end
    ) end
  )
  from state r
  join madzone.game_stages s on s.game_id = r.id and s.position = r.stage_position
  left join madzone.game_stage_points point on point.game_id = r.id and point.stage_position = s.position
  left join madzone.room_riddle_solves solved on solved.game_id = r.id and solved.team_id = r.team_id
    and solved.stage_position = s.position
  cross join lateral (select (point.riddle is not null and solved.game_id is null) as locked) gate;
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

  if not madzone.take_room_attempt(p_game, actor) then return 'rate_limited'; end if;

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
  if exists (select 1 from madzone.game_stage_points p
      where p.game_id = p_game and p.stage_position = p_stage and p.riddle is not null
      and not exists (select 1 from madzone.room_riddle_solves s
        where s.game_id = p.game_id and s.team_id = actor_team and s.stage_position = p.stage_position)) then
    perform madzone.record_game_audit(p_game, 'code_riddle_required', actor_team, actor, p_stage, checked_at);
    return 'riddle_required';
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

create or replace function public.submit_game_room_code(game uuid, stage integer, code text) returns jsonb
language plpgsql set search_path = ''
as $$
declare
  verdict text;
begin
  perform madzone.require_player_profile();
  verdict := madzone.submit_game_room_code(game, stage, code);
  return jsonb_build_object('result', verdict, 'room',
    case when verdict in ('accepted', 'bonus', 'duplicate', 'stage_changed', 'ended', 'paused', 'riddle_required')
      then madzone.game_room(game) end);
end;
$$;
