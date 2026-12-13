-- Old entries and the compatibility RPC can still carry a lead id. It no longer grants exclusive access.
drop trigger assign_stage_lead on madzone.game_entries;
drop function madzone.assign_stage_lead();

CREATE OR REPLACE FUNCTION madzone.game_room(p_game uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case when room.snapshot is null then null else visible.snapshot ||
    jsonb_build_object('runPhase', clock.phase, 'timeAdjustment', coalesce(adjustment.seconds, 0), 'incident', notice.payload, 'telegramNotice', madzone.game_telegram_preference(p_game))
    || madzone.crew_clock_snapshot(p_game, member.team_id, visible.snapshot, clock.started_at,
         least(clock.effective_at, clock.deadline - clock.paused_for), clock.phase)
    || case when clock.phase = 'waiting' and sanction.team_id is null then (
      select jsonb_build_object('waiting', jsonb_build_object(
        'coverPath', g.cover_path, 'duration', r.duration_minutes, 'city', c.name, 'timeZone', c.time_zone,
        'meeting', g.meeting_point, 'lat', g.meeting_lat, 'lng', g.meeting_lng,
        'players', (
          select jsonb_agg(jsonb_build_object('nickname', p.nickname, 'guest', s.is_guest,
            'captain', s.player_id = t.captain_id) order by (s.player_id = t.captain_id) desc, s.is_guest, p.nickname, s.player_id)
          from madzone.game_starters s join public.profiles p on p.id = s.player_id
          join madzone.teams t on t.id = s.team_id
          where s.game_id = member.game_id and s.team_id = member.team_id
        )))
      from madzone.games g join madzone.cities c on c.slug = g.city_slug
      join madzone.game_routes r on r.game_id = g.id where g.id = p_game
    ) else '{}'::jsonb end
    || case when sanction.team_id is not null then
      jsonb_build_object('phase', 'disqualified', 'stage', null, 'disqualificationReason', sanction.reason)
      else '{}'::jsonb end end
  from madzone.game_starters member
  cross join lateral (select madzone.game_room_before_incidents(p_game) as snapshot) room
  join lateral madzone.game_clock(p_game, statement_timestamp()) clock on true
  left join madzone.game_disqualifications sanction on sanction.game_id = member.game_id and sanction.team_id = member.team_id
  cross join lateral (select madzone.game_room_route_extras(
    p_game, member.team_id, madzone.game_room_stage_completion(
      p_game, member.team_id, madzone.game_room_route_content(p_game, room.snapshot), clock.started_at, clock.effective_at
    ), clock.started_at, clock.effective_at, case when sanction.team_id is null then clock.phase else 'stopped' end
  ) as snapshot) visible
  left join madzone.game_time_adjustments adjustment on adjustment.game_id = member.game_id and adjustment.team_id = member.team_id
  left join lateral (
    select jsonb_build_object('kind', a.kind, 'stage', a.stage_position, 'reason', a.message) payload
    from madzone.game_audit_events a
    where a.game_id = member.game_id and ((a.team_id = member.team_id and a.kind in ('incident_unlock', 'incident_skip', 'incident_reinstate'))
      or (a.team_id is null and a.kind = 'incident_skip'))
    order by a.occurred_at desc, a.id desc limit 1
  ) notice on true
  where member.game_id = p_game and member.player_id = (select auth.uid());
$function$;
CREATE OR REPLACE FUNCTION madzone.stage_completion_state(p_game uuid, p_team uuid, p_stage integer, p_started_at timestamp with time zone, p_effective_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'threshold', rule.threshold, 'found', codes.found, 'skipped', actions.skipped,
    'credited', coalesce(relief.credits, 0), 'originalThreshold', rule.original_threshold,
    'skipRemaining', greatest(0, rule.skip_limit - actions.skipped), 'skipPenaltySeconds', rule.skip_penalty_seconds,
    'surrenderRemaining', case when rule.surrender_seconds is not null then
      least(rule.surrender_seconds, greatest(0, ceil(extract(epoch from
        greatest(coalesce(p.stage_started_at, p_started_at), solve.effective_opened_at)
        + make_interval(secs => rule.surrender_seconds) - p_effective_at))))::integer end,
    'surrenderPenaltySeconds', case when rule.charge_surrender_penalty and rule.surrender_seconds is not null then
      round(rule.surrender_seconds::numeric * greatest(0, rule.threshold - codes.found - actions.skipped - coalesce(relief.credits, 0))
        / rule.threshold)::integer else 0 end,
    -- Preserve the flag for clients opened before deployment. The action RPC
    -- independently checks membership and locks the team's current progress.
    'isLead', exists (select 1 from madzone.game_starters s
      where s.game_id = entry.game_id and s.team_id = entry.team_id and s.player_id = (select auth.uid()))
  )
  from madzone.game_stage_completion rule
  join madzone.game_entries entry on entry.game_id = rule.game_id and entry.team_id = p_team and entry.locked_at is not null
  left join madzone.game_stage_relief relief on relief.game_id = rule.game_id and relief.team_id = p_team
    and relief.stage_position = rule.stage_position
  left join madzone.room_progress p on p.game_id = entry.game_id and p.team_id = entry.team_id
  left join madzone.room_riddle_solves solve on solve.game_id = rule.game_id and solve.team_id = p_team
    and solve.stage_position = rule.stage_position
  cross join lateral (
    select count(*) as found from madzone.room_finds f join madzone.game_codes c on c.game_id = f.game_id and c.code = f.code
    where f.game_id = p_game and f.team_id = p_team and c.stage_position = p_stage and not c.is_bonus
  ) codes
  cross join lateral (
    select count(*) as skipped from madzone.game_stage_actions a
    where a.game_id = p_game and a.team_id = p_team and a.stage_position = p_stage and a.kind = 'skip_code'
  ) actions
  where rule.game_id = p_game and rule.stage_position = p_stage
    and (not rule.relief_teams_only or relief.team_id is not null)
    and (solve.game_id is not null or not exists (select 1 from madzone.game_stage_points point
      where point.game_id = p_game and point.stage_position = p_stage and point.riddle is not null));
$function$;
