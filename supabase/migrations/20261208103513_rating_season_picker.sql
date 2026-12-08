create function madzone.ranked_season_dates(p_city text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  city_filter text := nullif(btrim(p_city), '');
begin
  perform madzone.require_player_profile();
  return (
    select coalesce(jsonb_agg(seasons.season_start order by seasons.season_start desc), '[]'::jsonb)
    from (
      select distinct result.season_start
      from madzone.game_result_snapshots result
      where result.ranked and (city_filter is null or result.city_slug = city_filter)
    ) seasons
  );
end;
$$;

revoke all on function madzone.ranked_season_dates(text) from public, anon, authenticated;
grant execute on function madzone.ranked_season_dates(text) to authenticated;

create or replace function public.season_team_ranking(city text default null, season_start date default null) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select madzone.season_team_ranking(city, season_start)
    || jsonb_build_object('seasons', madzone.ranked_season_dates(city));
$$;
