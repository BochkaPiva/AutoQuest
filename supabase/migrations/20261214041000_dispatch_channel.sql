-- Keep the operator gate, existing crew order and null fields. No scripts,
-- answers, secret codes, role descriptions or item content in dispatch.
alter function madzone.game_operation_workspace(uuid) rename to game_operation_workspace_before_story;
revoke all on function madzone.game_operation_workspace_before_story(uuid) from public,anon,authenticated;

create function madzone.game_operation_workspace(p_game uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  snapshot jsonb := madzone.game_operation_workspace_before_story(p_game);
  teams jsonb;
begin
  if snapshot is null then return null; end if;
  select jsonb_agg(t.crew || jsonb_strip_nulls(jsonb_build_object(
    'storyCount',f.total,
    'channelProgress',case when c.script is not null then jsonb_build_object(
      'occupied',(select count(*) from jsonb_object_keys(s.owners)),
      'total',jsonb_array_length(c.script->'roles'),
      'individual',c.script->>'mode'='individual',
      'answered',case when c.script->>'mode'='individual'
        then (select count(*) from jsonb_object_keys(s.solved_roles))
        else (s.solved_at is not null)::int end,
      'solved',s.solved_at is not null,
      'required',c.script->'required'
    ) end
  )) order by t.pos) into teams
  from jsonb_array_elements(snapshot->'teams') with ordinality t(crew,pos)
  left join (select team_id,count(*) as total from madzone.story_finds
    where game_id=p_game group by team_id) f on f.team_id=(t.crew->>'id')::uuid
  left join madzone.second_channels c on c.game_id=p_game and c.position=(t.crew->>'stagePosition')::int
    and snapshot->>'phase' in ('active','paused') and t.crew->>'finished'='false'
    and t.crew->>'pointLocked'='false' and t.crew->>'disqualified'='false'
  left join madzone.channel_teams s on s.game_id=c.game_id and s.position=c.position and s.team_id=(t.crew->>'id')::uuid;
  return snapshot || jsonb_build_object('teams',coalesce(teams,'[]'::jsonb));
end $$;
revoke all on function madzone.game_operation_workspace(uuid) from public,anon;
grant execute on function madzone.game_operation_workspace(uuid) to authenticated;
