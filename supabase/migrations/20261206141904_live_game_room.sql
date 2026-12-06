create table madzone.game_routes (
  game_id uuid primary key references madzone.games (id) on delete cascade,
  duration_minutes smallint not null check (duration_minutes between 1 and 1440)
);

create table madzone.game_stages (
  game_id uuid references madzone.game_routes (game_id) on delete cascade,
  position smallint check (position between 1 and 99),
  title text not null,
  task text not null,
  photo text check (photo ~ '^/images/[a-z0-9-]+[.]webp$'),
  hint text,
  hint_delay_seconds integer not null default 0 check (hint_delay_seconds >= 0),
  primary key (game_id, position)
);

create table madzone.game_codes (
  game_id uuid,
  stage_position smallint not null,
  code text check (code ~ '^[A-Z0-9]{5}$'),
  is_bonus boolean not null default false,
  primary key (game_id, code),
  foreign key (game_id, stage_position) references madzone.game_stages (game_id, position) on delete cascade
);
create index game_codes_stage_idx on madzone.game_codes (game_id, stage_position);

create table madzone.room_progress (
  game_id uuid,
  team_id uuid,
  stage_position smallint not null,
  stage_started_at timestamptz not null,
  finished_at timestamptz,
  revision integer not null default 0,
  primary key (game_id, team_id),
  foreign key (game_id, team_id) references madzone.game_entries (game_id, team_id) on delete cascade,
  foreign key (game_id, stage_position) references madzone.game_stages (game_id, position)
);
create index room_progress_stage_idx on madzone.room_progress (game_id, stage_position);

create table madzone.room_finds (
  game_id uuid,
  team_id uuid,
  code text,
  player_id uuid references public.profiles (id) on delete set null,
  found_at timestamptz not null,
  primary key (game_id, team_id, code),
  foreign key (game_id, team_id) references madzone.game_entries (game_id, team_id) on delete cascade,
  foreign key (game_id, code) references madzone.game_codes (game_id, code)
);
create index room_finds_code_idx on madzone.room_finds (game_id, code);
create index room_finds_player_idx on madzone.room_finds (player_id);

create table madzone.room_attempt_limits (
  game_id uuid,
  player_id uuid,
  window_started_at timestamptz not null,
  attempts smallint not null,
  primary key (game_id, player_id),
  foreign key (game_id, player_id) references madzone.game_starters (game_id, player_id) on delete cascade
);

alter table madzone.game_routes enable row level security;
alter table madzone.game_stages enable row level security;
alter table madzone.game_codes enable row level security;
alter table madzone.room_progress enable row level security;
alter table madzone.room_finds enable row level security;
alter table madzone.room_attempt_limits enable row level security;
revoke all on madzone.game_routes, madzone.game_stages, madzone.game_codes, madzone.room_progress,
  madzone.room_finds, madzone.room_attempt_limits from public, anon, authenticated;

create function madzone.game_room(p_game uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  with room as (
    select g.id, g.title, g.starts_at, g.starts_at + make_interval(mins => route.duration_minutes) as deadline,
      t.id as team_id, t.name as team_name, p.finished_at, coalesce(p.revision, 0) as revision,
      coalesce(p.stage_started_at, g.starts_at) as stage_started_at,
      coalesce(p.stage_position, (select min(s.position) from madzone.game_stages s where s.game_id = g.id)) as stage_position
    from madzone.game_starters member
    join madzone.games g on g.id = member.game_id and g.published
    join madzone.game_routes route on route.game_id = g.id
    join madzone.teams t on t.id = member.team_id
    left join madzone.room_progress p on p.game_id = g.id and p.team_id = t.id
    where member.game_id = p_game and member.player_id = (select auth.uid())
  ),
  state as (
    select room.*,
      case when finished_at is not null then 'finished'
        when statement_timestamp() >= deadline then 'expired'
        when statement_timestamp() < starts_at then 'waiting'
        else 'active' end as phase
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
    'startsAt', r.starts_at, 'deadline', r.deadline,
    'stageCount', (select count(*) from madzone.game_stages s where s.game_id = r.id),
    'completed', (select count(*) from madzone.game_stages s where s.game_id = r.id
      and (r.phase = 'finished' or s.position < r.stage_position)),
    'found', (select count(*) from finds where not is_bonus),
    'bonuses', (select count(*) from finds where is_bonus),
    'lastFind', (select jsonb_build_object('nickname', f.nickname, 'isBonus', f.is_bonus)
      from finds f order by f.found_at desc limit 1),
    'contribution', case when r.phase in ('finished', 'expired') then coalesce((
      select jsonb_agg(to_jsonb(player) order by player.codes desc, player.nickname)
      from (
        select coalesce(f.nickname, 'Участник') as nickname,
          count(*) filter (where not f.is_bonus) as codes, count(*) filter (where f.is_bonus) as bonuses
        from finds f group by f.player_id, f.nickname
      ) player
    ), '[]'::jsonb) end,
    'stage', case when r.phase = 'active' then jsonb_build_object(
      'position', s.position, 'title', s.title, 'task', s.task, 'photo', s.photo,
      'required', (select count(*) from madzone.game_codes c
        where c.game_id = r.id and c.stage_position = s.position and not c.is_bonus),
      'found', (select count(*) from finds f where f.stage_position = s.position and not f.is_bonus),
      'bonusTotal', (select count(*) from madzone.game_codes c
        where c.game_id = r.id and c.stage_position = s.position and c.is_bonus),
      'bonusFound', (select count(*) from finds f where f.stage_position = s.position and f.is_bonus),
      'hintAt', case when s.hint is not null then r.stage_started_at + make_interval(secs => s.hint_delay_seconds) end,
      'hint', case when statement_timestamp() >= r.stage_started_at + make_interval(secs => s.hint_delay_seconds)
        then s.hint end
    ) end
  )
  from state r join madzone.game_stages s on s.game_id = r.id and s.position = r.stage_position;
$$;

create function madzone.submit_game_room_code(p_game uuid, p_stage integer, p_code text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  actor_team uuid;
  start_time timestamptz;
  deadline timestamptz;
  checked_at timestamptz;
  progress madzone.room_progress;
  found_code madzone.game_codes;
  first_stage smallint;
  next_stage smallint;
  attempt_count integer;
  normalized text := upper(btrim(p_code));
begin
  select s.team_id, g.starts_at, g.starts_at + make_interval(mins => r.duration_minutes)
    into actor_team, start_time, deadline
  from madzone.game_starters s
  join madzone.games g on g.id = s.game_id and g.published
  join madzone.game_routes r on r.game_id = s.game_id
  where s.game_id = p_game and s.player_id = actor;
  if actor_team is null then return 'forbidden'; end if;
  if normalized is null or normalized !~ '^[A-Z0-9]{5}$' then return 'format'; end if;
  if clock_timestamp() < start_time then return 'waiting'; end if;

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
    values (p_game, actor_team, first_stage, start_time) on conflict (game_id, team_id) do nothing;
  select * into progress from madzone.room_progress p
    where p.game_id = p_game and p.team_id = actor_team for update;
  checked_at := clock_timestamp();

  -- Recognize a late replay even if the first request closed the stage or the game.
  if exists (select 1 from madzone.room_finds f
      where f.game_id = p_game and f.team_id = actor_team and f.code = normalized) then return 'duplicate'; end if;
  if progress.finished_at is not null or checked_at >= deadline then return 'ended'; end if;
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
      stage_position = coalesce(next_stage, p.stage_position), stage_started_at = checked_at,
      finished_at = case when next_stage is null then checked_at end, revision = p.revision + 1
      where p.game_id = p_game and p.team_id = actor_team;
  else
    update madzone.room_progress p set revision = p.revision + 1
      where p.game_id = p_game and p.team_id = actor_team;
  end if;
  return case when found_code.is_bonus then 'bonus' else 'accepted' end;
end;
$$;

create function public.game_room(game uuid) returns jsonb language sql stable set search_path = ''
as $$ select madzone.game_room(game); $$;

create function public.submit_game_room_code(game uuid, stage integer, code text) returns jsonb
language plpgsql set search_path = ''
as $$
declare
  verdict text := madzone.submit_game_room_code(game, stage, code);
begin
  return jsonb_build_object('result', verdict, 'room',
    case when verdict in ('accepted', 'bonus', 'duplicate', 'stage_changed', 'ended')
      then madzone.game_room(game) end);
end;
$$;

revoke execute on function public.game_room(uuid), public.submit_game_room_code(uuid, integer, text),
  madzone.game_room(uuid), madzone.submit_game_room_code(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.game_room(uuid), public.submit_game_room_code(uuid, integer, text),
  madzone.game_room(uuid), madzone.submit_game_room_code(uuid, integer, text) to authenticated;

create or replace function madzone.game_catalog(city text, since timestamptz, game uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(to_jsonb(announcement) order by announcement."startsAt", announcement.id), '[]'::jsonb)
  from (
    select g.id, g.title, g.summary, g.ranked, g.starts_at as "startsAt",
      g.registration_closes_at as "registrationClosesAt", g.registration_closes_at > now() as "registrationOpen",
      g.min_players as "minPlayers", g.max_players as "maxPlayers",
      r.game_id is not null as "hasRoom",
      case when g.starts_at > now() then 'upcoming'
        when now() < g.starts_at + make_interval(mins => r.duration_minutes) then 'live'
        else 'finished' end as phase,
      jsonb_build_object('slug', c.slug, 'name', c.name, 'timeZone', c.time_zone) as city,
      case when g.meeting_point is not null then
        jsonb_build_object('label', g.meeting_point, 'lat', g.meeting_lat, 'lng', g.meeting_lng)
      end as "meetingPoint"
    from madzone.games g
    join madzone.cities c on c.slug = g.city_slug
    left join madzone.game_routes r on r.game_id = g.id
    where g.published and (city is null or g.city_slug = city)
      and ((game is not null and g.id = game) or (game is null and (
        g.starts_at >= coalesce(since, now())
        or (since is null and r.game_id is not null and g.starts_at + make_interval(mins => r.duration_minutes) > now())
      )))
    order by g.starts_at, g.id
    limit 100
  ) announcement;
$$;
