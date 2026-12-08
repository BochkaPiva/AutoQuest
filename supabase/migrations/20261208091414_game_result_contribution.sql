create function madzone.game_result_contribution(p_game uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  with crew as (
    select starter.team_id, team.name, snapshot.started_at, city.time_zone
    from madzone.game_starters starter
    join madzone.game_entries entry on entry.game_id = starter.game_id and entry.team_id = starter.team_id
      and entry.locked_at is not null
    join madzone.game_result_snapshots snapshot on snapshot.game_id = starter.game_id
    join madzone.cities city on city.slug = snapshot.city_slug
    join madzone.teams team on team.id = starter.team_id
    where starter.game_id = p_game and starter.player_id = (select auth.uid())
  )
  select jsonb_build_object('teamId', crew.team_id, 'team', crew.name, 'startedAt', crew.started_at, 'timeZone', crew.time_zone,
    'members', coalesce((
      select jsonb_agg(to_jsonb(member) order by member.codes desc, member.nickname)
      from (
        select starter.player_id as id, profile.nickname,
          count(find.code) filter (where not code.is_bonus) as codes,
          count(find.code) filter (where code.is_bonus) as bonuses
        from madzone.game_starters starter
        left join public.profiles profile on profile.id = starter.player_id
        left join madzone.room_finds find on find.game_id = starter.game_id and find.team_id = starter.team_id
          and find.player_id = starter.player_id
        left join madzone.game_codes code on code.game_id = find.game_id and code.code = find.code
        where starter.game_id = p_game and starter.team_id = crew.team_id
        group by starter.player_id, profile.nickname
      ) member
    ), '[]'::jsonb),
    'riddles', coalesce((
      select jsonb_agg(jsonb_build_object('stage', event.stage_position, 'title', event.stage_title, 'nickname', event.actor_nickname)
        order by event.stage_position, event.id)
      from madzone.game_audit_events event
      where event.game_id = p_game and event.team_id = crew.team_id and event.kind = 'riddle_solved'
    ), '[]'::jsonb),
    'decisions', coalesce((
      select jsonb_agg(jsonb_build_object('kind', event.kind, 'stage', event.stage_position, 'reason', event.message)
        order by event.id)
      from madzone.game_audit_events event
      where event.game_id = p_game and (event.team_id = crew.team_id or event.team_id is null)
        and event.kind in ('incident_credit', 'incident_skip', 'incident_time', 'incident_disqualify', 'incident_reinstate')
    ), '[]'::jsonb))
  from crew;
$$;

create function public.game_result_contribution(game uuid) returns jsonb
language sql stable security invoker set search_path = ''
as $$ select madzone.game_result_contribution(game); $$;

revoke all on function madzone.game_result_contribution(uuid), public.game_result_contribution(uuid) from public, anon;
grant execute on function madzone.game_result_contribution(uuid), public.game_result_contribution(uuid) to authenticated;
