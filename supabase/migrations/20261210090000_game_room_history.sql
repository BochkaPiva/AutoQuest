create function public.game_room_history(game uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform madzone.require_player_profile();
  return (with access as (
    select s.team_id, p.stage_position, clock.phase, route.intro
    from madzone.game_starters s
    join madzone.games g on g.id = s.game_id and g.published and g.moderated_at is null
    join madzone.game_entries e on e.game_id = s.game_id and e.team_id = s.team_id and e.locked_at is not null
    join madzone.game_routes route on route.game_id = s.game_id
    join lateral madzone.game_clock(s.game_id,statement_timestamp()) clock on true
    left join madzone.room_progress p on p.game_id = s.game_id and p.team_id = s.team_id
    where s.game_id = game and s.player_id = (select auth.uid())
      and not madzone.crew_is_disqualified(game)
  ), first as (select min(s.position) as position from madzone.game_stages s where s.game_id = game)
  select jsonb_build_object('intro',case when a.phase <> 'waiting' then a.intro end, 'stages',coalesce((
    select jsonb_agg(jsonb_build_object(
      'position', s.position, 'title', case when gate.unlocked then s.title else 'Загадка этапа' end,
      'riddle', point.riddle, 'task', case when gate.unlocked then s.task end,
      'point', case when gate.unlocked and point.game_id is not null then
        jsonb_build_object('label',point.point_label,'lat',point.latitude,'lng',point.longitude,'maps',point.map_links) end,
      'media', assets.items
    ) order by s.position)
    from madzone.game_stages s
    left join madzone.game_stage_points point on point.game_id = s.game_id and point.stage_position = s.position
    left join madzone.room_riddle_solves solve on solve.game_id = s.game_id and solve.stage_position = s.position and solve.team_id = a.team_id
    cross join lateral (select point.riddle is null or solve.game_id is not null as unlocked) gate
    cross join lateral (
      select coalesce(jsonb_object_agg(m.slot,jsonb_build_object('id', asset.id, 'mime', asset.mime, 'bytes', asset.bytes)), '{}'::jsonb) as items
      from madzone.stage_media m join madzone.game_media asset on asset.id = m.medium and asset.ready
      where m.game_id = s.game_id and m.position = s.position
        and (m.slot in ('intro','riddle') or (m.slot = 'task' and gate.unlocked))
    ) assets
    where a.phase <> 'waiting' and s.game_id = game and s.position <= coalesce(a.stage_position, first.position)
      and ((s.position = first.position and not exists (
        select 1 from madzone.game_removed_stages removed
        where removed.game_id = game and removed.stage_position = s.position
      )) or exists (
        select 1 from madzone.game_audit_events visited where visited.game_id = game and visited.team_id = a.team_id
          and visited.kind = 'stage_opened' and visited.stage_position = s.position
      ))
  ), '[]'::jsonb))
  from access a cross join first);
end;
$$;

create function public.game_room_history_media(game uuid, stage integer, purpose text, medium uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select step.value->'media'->purpose || jsonb_build_object('path', m.draft_id::text || '/' || m.id::text)
  from jsonb_array_elements(public.game_room_history(game)->'stages') step(value)
  join madzone.game_media m on m.id = medium and m.ready
  where purpose in ('intro','riddle','task') and (step.value->>'position')::integer = stage
    and step.value->'media'->purpose->>'id' = medium::text;
$$;

revoke all on function public.game_room_history(uuid), public.game_room_history_media(uuid,integer,text,uuid)
from public, anon, authenticated;
grant execute on function public.game_room_history(uuid), public.game_room_history_media(uuid,integer,text,uuid)
to authenticated;
