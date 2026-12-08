create function madzone.game_season_start(p_local_date date) returns date
language sql immutable strict set search_path = ''
as $$
  select (date_trunc('quarter', p_local_date + interval '1 month') - interval '1 month')::date;
$$;

create table madzone.game_result_snapshots (
  game_id uuid primary key references madzone.games (id) on delete restrict,
  title text not null,
  city_slug text not null references madzone.cities (slug) on delete restrict,
  started_at timestamptz not null,
  season_start date not null check (season_start = madzone.game_season_start(season_start)),
  ranked boolean not null,
  version integer not null check (version >= 0),
  confirmed_at timestamptz not null,
  confirmed_by uuid references auth.users (id) on delete set null
);
create index game_results_ranked_season_idx on madzone.game_result_snapshots (season_start, city_slug, game_id)
  where ranked;
create index game_result_snapshots_city_idx on madzone.game_result_snapshots (city_slug);
create index game_result_snapshots_actor_idx on madzone.game_result_snapshots (confirmed_by);

create table madzone.game_result_teams (
  game_id uuid references madzone.game_result_snapshots (game_id) on delete restrict,
  team_id uuid,
  team_name text not null,
  place integer not null check (place > 0),
  elapsed_seconds integer not null check (elapsed_seconds >= 0),
  points integer not null check (points in (0, 1, 3, 5, 7, 10)),
  primary key (game_id, team_id)
);

alter table madzone.game_result_snapshots enable row level security;
alter table madzone.game_result_teams enable row level security;
revoke all on madzone.game_result_snapshots, madzone.game_result_teams from public, anon, authenticated;

alter table madzone.game_audit_events drop constraint game_audit_events_kind_check;
alter table madzone.game_audit_events add constraint game_audit_events_kind_check check (kind in (
  'start', 'pause', 'resume', 'finish', 'announce', 'code_accepted', 'code_bonus', 'code_incorrect',
  'code_duplicate', 'code_stage_changed', 'code_paused', 'code_ended', 'stage_opened', 'team_finished',
  'roster_locked', 'hint_opened', 'riddle_solved', 'riddle_incorrect', 'code_riddle_required', 'results_confirmed'
));

-- The final code writes stage_started_at = clock.effective_at alongside finished_at.
-- Use that effective timestamp, since later pauses must not change earlier finishes.
create function madzone.live_game_result_standings(p_game uuid, p_started_at timestamptz)
returns table (team_id uuid, team_name text, place integer, elapsed_seconds integer)
language sql stable set search_path = ''
as $$
  with finishers as (
    select p.team_id, t.name,
      floor(extract(epoch from p.stage_started_at - p_started_at))::integer as elapsed
    from madzone.room_progress p
    join madzone.game_entries entry on entry.game_id = p.game_id and entry.team_id = p.team_id
      and entry.locked_at is not null
    join madzone.teams t on t.id = p.team_id
    where p.game_id = p_game and p.finished_at is not null and p.stage_started_at >= p_started_at
  )
  select f.team_id, f.name, rank() over (order by f.elapsed)::integer, f.elapsed
  from finishers f;
$$;

create function madzone.game_results_workspace(p_game uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  is_operator boolean := madzone.is_game_operator(p_game);
  is_participant boolean;
  snapshot madzone.game_result_snapshots;
  room record;
  standings jsonb;
begin
  perform madzone.require_player_profile();
  select exists (
    select 1 from madzone.game_starters s
    join madzone.game_entries entry on entry.game_id = s.game_id and entry.team_id = s.team_id
      and entry.locked_at is not null
    where s.game_id = p_game and s.player_id = (select auth.uid())
  ) into is_participant;
  if not (is_operator or is_participant) then return null; end if;
  select * into snapshot from madzone.game_result_snapshots r where r.game_id = p_game;
  if found then
    return jsonb_build_object('state', 'confirmed', 'canOperate', is_operator, 'canConfirm', false,
      'version', snapshot.version, 'title', snapshot.title, 'ranked', snapshot.ranked,
      'standings', coalesce((
        select jsonb_agg(jsonb_build_object('teamId', t.team_id, 'name', t.team_name,
          'place', t.place, 'elapsedSeconds', t.elapsed_seconds)
          order by t.place, lower(t.team_name), t.team_id)
        from madzone.game_result_teams t where t.game_id = p_game
      ), '[]'::jsonb));
  end if;
  select g.title, g.ranked, clock.phase, clock.started_at, clock.version into room
    from madzone.games g
    join lateral madzone.game_clock(g.id, statement_timestamp()) clock on true
    where g.id = p_game;
  if not found then return null; end if;
  standings := '[]'::jsonb;
  if is_operator then
    select coalesce(jsonb_agg(jsonb_build_object('teamId', t.team_id, 'name', t.team_name,
      'place', t.place, 'elapsedSeconds', t.elapsed_seconds)
      order by t.place, lower(t.team_name), t.team_id), '[]'::jsonb)
    into standings from madzone.live_game_result_standings(p_game, room.started_at) t;
  end if;

  return jsonb_build_object('state', case when room.phase in ('stopped', 'expired') then 'pending'
      when room.phase = 'waiting' then 'waiting' else 'running' end,
    'canOperate', is_operator,
    'canConfirm', is_operator and room.phase in ('stopped', 'expired'),
    'version', room.version, 'title', room.title, 'ranked', room.ranked, 'standings', standings);
end;
$$;

create function madzone.confirm_game_results(p_game uuid, p_expected_version integer) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  event madzone.games;
  clock record;
  confirmed_at timestamptz;
  season_start date;
begin
  perform madzone.require_player_profile();
  if not madzone.is_game_operator(p_game) then return 'forbidden'; end if;

  -- The operator and code RPCs take this same route lock before changing the run.
  perform 1 from madzone.game_routes where game_id = p_game for update;
  if not found then return 'unavailable'; end if;
  perform 1 from madzone.game_operators where game_id = p_game and user_id = actor for key share;
  if not found then return 'forbidden'; end if;
  if exists (select 1 from madzone.game_result_snapshots r where r.game_id = p_game) then
    return 'already_confirmed';
  end if;

  select * into event from madzone.games where id = p_game and published for share;
  if not found then return 'unavailable'; end if;
  confirmed_at := clock_timestamp();
  select * into clock from madzone.game_clock(p_game, confirmed_at);
  if not found then return 'unavailable'; end if;
  if p_expected_version is distinct from clock.version then return 'stale'; end if;
  if clock.phase not in ('stopped', 'expired') then return 'not_finished'; end if;
  select madzone.game_season_start((clock.started_at at time zone c.time_zone)::date) into strict season_start
  from madzone.cities c where c.slug = event.city_slug;
  insert into madzone.game_result_snapshots
    (game_id, title, city_slug, started_at, season_start, ranked, version, confirmed_at, confirmed_by)
  values (p_game, event.title, event.city_slug, clock.started_at, season_start, event.ranked, clock.version, confirmed_at, actor);

  insert into madzone.game_result_teams (game_id, team_id, team_name, place, elapsed_seconds, points)
  select p_game, t.team_id, t.team_name, t.place, t.elapsed_seconds,
    case when event.ranked then case t.place when 1 then 10 when 2 then 7 when 3 then 5 when 4 then 3 else 1 end
      else 0 end
  from madzone.live_game_result_standings(p_game, clock.started_at) t;
  perform madzone.record_game_audit(p_game, 'results_confirmed', null, actor, null, confirmed_at);
  return 'ok';
end;
$$;

create function madzone.season_team_ranking(p_city text, p_season_start date) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  starts_on date := madzone.game_season_start(coalesce(p_season_start,
    (statement_timestamp() at time zone 'Asia/Omsk')::date));
  ends_on date := (starts_on + interval '3 months')::date;
  city_filter text := nullif(btrim(p_city), '');
  season_label text;
begin
  perform madzone.require_player_profile();
  season_label := case extract(month from starts_on)
    when 3 then 'Весна' when 6 then 'Лето' when 9 then 'Осень' else 'Зима' end || ' ' || to_char(starts_on, 'YYYY') ||
    case when extract(month from starts_on) = 12 then '/' || to_char(ends_on, 'YY') else '' end;
  return (
    with score as (
      select t.team_id, (array_agg(t.team_name order by r.started_at desc, r.game_id desc))[1] as team,
        sum(t.points) as points, count(*) as games, count(*) filter (where t.place = 1) as wins
      from madzone.game_result_snapshots r
      join madzone.game_result_teams t on t.game_id = r.game_id
      where r.ranked and r.season_start = starts_on and (city_filter is null or r.city_slug = city_filter)
      group by t.team_id
    ), ranking as (
      select rank() over (order by points desc) as place, team, points, games, wins, team_id from score
      order by points desc, wins desc, lower(team), team_id limit 100
    )
    select jsonb_build_object(
      'startsOn', starts_on, 'endsOn', ends_on, 'seasonLabel', season_label,
      'cities', coalesce((select jsonb_agg(jsonb_build_object('slug', slug, 'name', name) order by name)
        from madzone.cities), '[]'::jsonb),
      'standings', coalesce((select jsonb_agg(jsonb_build_object('place', place, 'team', team, 'points', points,
        'games', games, 'wins', wins) order by place, wins desc, lower(team), team_id) from ranking), '[]'::jsonb)
    )
  );
end;
$$;

create function public.game_results_workspace(game uuid) returns jsonb
language sql stable security invoker set search_path = ''
as $$ select madzone.game_results_workspace(game); $$;

create function public.confirm_game_results(game uuid, expected_version integer) returns text
language sql security invoker set search_path = ''
as $$ select madzone.confirm_game_results(game, expected_version); $$;

create function public.season_team_ranking(city text default null, season_start date default null) returns jsonb
language sql stable security invoker set search_path = ''
as $$ select madzone.season_team_ranking(city, season_start); $$;

revoke all on function madzone.game_season_start(date), madzone.live_game_result_standings(uuid, timestamptz)
from public, anon, authenticated;
revoke all on function madzone.game_results_workspace(uuid), madzone.confirm_game_results(uuid, integer),
  madzone.season_team_ranking(text, date), public.game_results_workspace(uuid),
  public.confirm_game_results(uuid, integer), public.season_team_ranking(text, date)
from public, anon, authenticated;
grant execute on function madzone.game_results_workspace(uuid), madzone.confirm_game_results(uuid, integer),
  madzone.season_team_ranking(text, date), public.game_results_workspace(uuid),
  public.confirm_game_results(uuid, integer), public.season_team_ranking(text, date)
to authenticated;
