-- The confirmed protocol supplies the city, season, participants and finishes.
create view madzone.player_game_contributions as
select s.player_id, r.game_id, r.city_slug, r.season_start, r.ranked,
  coalesce(t.place, 0) as place, codes.total as codes, riddles.total as riddles
from madzone.game_result_snapshots r
join madzone.games g on g.id = r.game_id and g.moderated_at is null
join madzone.game_starters s on s.game_id = r.game_id
left join madzone.game_result_teams t on t.game_id = r.game_id and t.team_id = s.team_id
cross join lateral (
  select count(*) as total from madzone.room_finds f
  join madzone.game_codes c on c.game_id = f.game_id and c.code = f.code
  where f.game_id = r.game_id and f.team_id = s.team_id and f.player_id = s.player_id
    and not exists (select 1 from madzone.game_removed_stages m
      where m.game_id = c.game_id and m.stage_position = c.stage_position)
) codes
cross join lateral (
  select count(*) as total from madzone.room_riddle_solves a
  where a.game_id = r.game_id and a.team_id = s.team_id and a.player_id = s.player_id
    and not exists (select 1 from madzone.game_removed_stages m
      where m.game_id = a.game_id and m.stage_position = a.stage_position)
) riddles
where not exists (select 1 from madzone.game_disqualifications d
  where d.game_id = s.game_id and d.team_id = s.team_id);

create function madzone.player_lifetime_progress(p_player uuid)
returns table (xp bigint, codes bigint, riddles bigint, finishes bigint, podiums bigint, wins bigint)
language sql stable set search_path = ''
as $$
  select coalesce(sum(10 * c.codes + 30 * c.riddles), 0)::bigint + 50 * count(*) filter (where c.place > 0),
    coalesce(sum(c.codes), 0)::bigint, coalesce(sum(c.riddles), 0)::bigint,
    count(*) filter (where c.place > 0),
    count(*) filter (where c.ranked and c.place between 1 and 3),
    count(*) filter (where c.ranked and c.place = 1)
  from madzone.player_game_contributions c where c.player_id = p_player;
$$;

create function madzone.player_level_threshold(level integer) returns integer
language sql immutable strict set search_path = ''
as $$ select 150 * (level - 1) + 5 * (level - 1) * (level - 2); $$;

create function public.season_player_ranking(city text default null, season_start date default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  starts_on date := madzone.game_season_start(coalesce(season_start,
    (statement_timestamp() at time zone 'Asia/Omsk')::date));
  ends_on date := (starts_on + interval '3 months')::date;
  city_filter text := nullif(btrim(city), '');
  viewer uuid := (select auth.uid());
begin
  perform madzone.require_player_profile();
  return (
    with score as (
      select c.player_id, sum(c.codes)::bigint as codes, sum(c.riddles)::bigint as riddles,
        sum(c.codes + 3 * c.riddles)::bigint as points
      from madzone.player_game_contributions c
      where c.ranked and c.season_start = starts_on and (city_filter is null or c.city_slug = city_filter)
      group by c.player_id having sum(c.codes + 3 * c.riddles) > 0
    ), ranking as (
      select rank() over (order by s.points desc) as place, s.*, p.nickname, a.avatar_version
      from score s join public.profiles p on p.id = s.player_id and p.nickname is not null
      left join madzone.player_card_settings a on a.player_id = s.player_id
    ), rows as (
      select place, nickname, player_id, points, jsonb_build_object('place', place, 'nickname', nickname,
        'avatarVersion', avatar_version, 'points', points, 'codes', codes, 'riddles', riddles) as entry
      from ranking
    )
    select jsonb_build_object(
      'startsOn', starts_on, 'endsOn', ends_on, 'seasons', madzone.ranked_season_dates(city_filter),
      'cities', coalesce((select jsonb_agg(jsonb_build_object('slug', slug, 'name', name) order by name)
        from madzone.cities), '[]'::jsonb),
      'total', (select count(*) from rows),
      'own', (select entry from rows where player_id = viewer),
      'standings', coalesce((select jsonb_agg(v.entry order by v.place, v.nickname, v.player_id)
        from (select * from rows order by place, nickname, player_id limit 100) v), '[]'::jsonb)
    )
  );
end;
$$;

create function public.team_player_workspace() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  viewer uuid := (select auth.uid());
  crew uuid;
  manage boolean;
begin
  perform madzone.require_player_profile();
  select m.team_id, (m.is_deputy or t.captain_id = viewer) into crew, manage
  from madzone.team_members m join madzone.teams t on t.id = m.team_id where m.user_id = viewer;
  return jsonb_build_object(
    'members', coalesce((
      select jsonb_object_agg(m.user_id, p.xp) from madzone.team_members m
      cross join lateral madzone.player_lifetime_progress(m.user_id) p where m.team_id = crew
    ), '{}'::jsonb),
    'games', coalesce((
      select jsonb_agg(to_jsonb(choice) order by choice."startsAt", choice.id) from (
        select g.id, g.title, g.starts_at as "startsAt", c.name as city, c.time_zone as "timeZone"
        from madzone.games g join madzone.cities c on c.slug = g.city_slug
        left join madzone.game_entries e on e.game_id = g.id and e.team_id = crew
        where manage and g.published and g.moderated_at is null and g.registration_closes_at > statement_timestamp()
          and e.locked_at is null
        order by g.starts_at, g.id limit 50
      ) choice
    ), '[]'::jsonb),
    'invites', coalesce((
      select jsonb_agg(jsonb_build_object('gameId', g.id, 'title', g.title, 'teamId', t.id,
        'teamName', t.name, 'status', r.guest_status) order by g.starts_at, t.name, t.id)
      from madzone.game_roster r join madzone.games g on g.id = r.game_id
      join madzone.teams t on t.id = r.team_id
      join madzone.game_entries e on e.game_id = r.game_id and e.team_id = r.team_id
      where r.player_id = viewer and r.guest_status in ('pending', 'accepted') and g.published
        and g.moderated_at is null and g.registration_closes_at > statement_timestamp() and e.locked_at is null
        and not exists (select 1 from madzone.game_starters s where s.game_id = g.id and s.player_id = viewer)
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on madzone.player_game_contributions from public, anon, authenticated;
revoke all on function madzone.player_lifetime_progress(uuid), madzone.player_level_threshold(integer),
  public.season_player_ranking(text, date), public.team_player_workspace() from public, anon, authenticated;
grant execute on function public.season_player_ranking(text, date), public.team_player_workspace() to authenticated;


create or replace function madzone.player_card(p_handle text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform madzone.require_player_profile();
  return (
    with viewer as (select auth.uid() as id),
    subject as (
      select p.id, p.nickname, p.display_name, c.name as city, s.avatar_version, s.show_name, m.team_id, p.id = v.id as own
      from viewer v join public.profiles p on (p_handle is null and p.id = v.id) or p.nickname = lower(p_handle)
      join madzone.cities c on c.slug = p.home_city
      left join madzone.player_card_settings s on s.player_id = p.id
      left join madzone.team_members m on m.user_id = p.id
      where p.nickname is not null
    ), runs as (
      select g.id, g.title, g.starts_at, c.time_zone, result.place = 1 as won,
        case when progress.finished_at is not null then 'finished' when clock.phase = 'stopped' then 'closed' else 'expired' end as outcome
      from subject p join madzone.game_starters s on s.player_id = p.id
      join madzone.games g on g.id = s.game_id and g.published
      join madzone.cities c on c.slug = g.city_slug
      join lateral madzone.game_clock(g.id, statement_timestamp()) clock on true
      left join madzone.room_progress progress on progress.game_id = s.game_id and progress.team_id = s.team_id
      left join madzone.game_result_teams result on result.game_id = s.game_id and result.team_id = s.team_id
      where clock.phase in ('stopped', 'expired') or progress.finished_at is not null
    ), summary as (
      select count(*) as games, count(*) filter (where won) as wins from runs
    )
    select jsonb_build_object(
      'nickname', p.nickname, 'name', case when p.own or p.show_name then p.display_name end,
      'showName', case when p.own then coalesce(p.show_name, false) end,
      'city', p.city, 'avatarVersion', p.avatar_version, 'own', p.own,
      'games', summary.games, 'wins', summary.wins, 'codes', progress.codes,
      'experience', jsonb_build_object('level', current_level.level) ||
        case when p.own then jsonb_build_object(
          'xp', progress.xp,
          'levelStartXp', madzone.player_level_threshold(current_level.level),
          'nextLevelXp', case when current_level.level < 30 then madzone.player_level_threshold(current_level.level + 1) end
        ) else '{}'::jsonb end,
      'progression', case when p.own then to_jsonb(progress) - 'xp' end,
      'team', (
        select jsonb_build_object('name', t.name, 'members', coalesce((
          select jsonb_agg(to_jsonb(recent)) from (
            select member.nickname, ms.avatar_version as "avatarVersion"
            from madzone.team_members tm join public.profiles member on member.id = tm.user_id
            left join madzone.player_card_settings ms on ms.player_id = member.id
            where tm.team_id = t.id and member.nickname is not null
            order by tm.user_id = t.captain_id desc, member.nickname limit 3
          ) recent
        ), '[]'::jsonb))
        from madzone.teams t where t.id = p.team_id
      ),
      'canInvite', not p.own and p.team_id is null and exists (
        select 1 from madzone.teams t where t.captain_id = (select id from viewer)
      ),
      'history', coalesce((select jsonb_agg(to_jsonb(recent) order by recent."startsAt" desc) from (
        select id, title, starts_at as "startsAt", time_zone as "timeZone", outcome
        from runs order by starts_at desc, id limit 10
      ) recent), '[]'::jsonb)
    )
    from subject p cross join summary
    cross join lateral madzone.player_lifetime_progress(p.id) progress
    cross join lateral (
      select max(l.level) as level from generate_series(1, 30) l(level)
      where madzone.player_level_threshold(l.level) <= progress.xp
    ) current_level
  );
end;
$$;
