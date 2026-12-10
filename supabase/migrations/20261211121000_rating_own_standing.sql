create or replace function madzone.season_team_ranking(p_city text, p_season_start date) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  starts_on date := madzone.game_season_start(coalesce(p_season_start,
    (statement_timestamp() at time zone 'Asia/Omsk')::date));
  ends_on date := (starts_on + interval '3 months')::date;
  city_filter text := nullif(btrim(p_city), '');
  season_label text;
  own_team uuid;
begin
  perform madzone.require_player_profile();
  select team_id into own_team from madzone.team_members where user_id = (select auth.uid());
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
    ), visible as (
      select * from ranking order by place, wins desc, lower(team), team_id limit 100
    )
    select jsonb_build_object(
      'startsOn', starts_on, 'endsOn', ends_on, 'seasonLabel', season_label,
      'cities', coalesce((select jsonb_agg(jsonb_build_object('slug', slug, 'name', name) order by name)
        from madzone.cities), '[]'::jsonb),
      'total', (select count(*) from ranking),
      'own', (select jsonb_build_object('teamId', team_id, 'team', team, 'place', place, 'points', points)
        from ranking where team_id = own_team),
      'standings', coalesce((select jsonb_agg(jsonb_build_object('place', v.place, 'team', v.team, 'points', v.points,
        'games', v.games, 'wins', v.wins, 'teamId', v.team_id, 'hasPicture', t.picture is not null,
        'motto', t.motto) order by v.place, v.wins desc, lower(v.team), v.team_id)
        from visible v left join madzone.teams t on t.id = v.team_id), '[]'::jsonb)
    )
  );
end;
$$;
