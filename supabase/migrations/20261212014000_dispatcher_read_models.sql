alter table madzone.games add column if not exists cover_path text
  check (cover_path ~ '^/images/game-covers/[a-z0-9][a-z0-9_-]*[.](webp|jpg|png)$');

create or replace function madzone.operator_games() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', g.id, 'title', g.title, 'city', city.name, 'startsAt', g.starts_at,
    'timeZone', city.time_zone, 'phase', coalesce(clock.phase, 'unavailable'), 'coverPath', g.cover_path,
    'crewCount', (select count(distinct starter.team_id) from madzone.game_starters starter where starter.game_id = g.id)
  ) order by case clock.phase when 'active' then 0 when 'paused' then 0 when 'waiting' then 1 else 2 end,
    case when clock.phase = 'waiting' then g.starts_at end, g.starts_at desc, g.id), '[]'::jsonb)
  from madzone.game_operators member
  join madzone.games g on g.id = member.game_id
  join madzone.cities city on city.slug = g.city_slug
  left join lateral madzone.game_clock(g.id, statement_timestamp()) clock on true
  where member.user_id = (select auth.uid());
$$;

create or replace function public.game_operation_workspace(game uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  snapshot jsonb;
  route jsonb;
begin
  perform madzone.require_player_profile();
  if not madzone.is_game_operator(game) then return null; end if;
  snapshot := madzone.game_operation_workspace(game);
  if snapshot is null then return null; end if;
  select jsonb_build_object(
    'startsAt', g.starts_at,
    'crewNumbers', coalesce((
      select jsonb_object_agg(crew.team_id, crew.number)
      from (select entry.team_id, row_number() over (order by entry.locked_at, entry.team_id) as number
        from madzone.game_entries entry where entry.game_id = g.id and entry.locked_at is not null) crew
    ), '{}'::jsonb),
    'routeReady', g.published and count(stage.position) > 0
      and coalesce(bool_and(gate.kind is not null or codes.required > 0), false),
    'stages', coalesce(jsonb_agg(jsonb_build_object(
      'position', stage.position, 'title', stage.title,
      'riddle', point.riddle is not null, 'threshold', coalesce(rule.threshold, codes.required)
    ) order by stage.position) filter (where stage.position is not null), '[]'::jsonb)
  ) into route
  from madzone.games g
  left join madzone.game_stages stage on stage.game_id = g.id
  left join madzone.game_stage_clock_gates gate on gate.game_id = g.id and gate.stage_position = stage.position
  left join madzone.game_stage_points point on point.game_id = g.id and point.stage_position = stage.position
  left join madzone.game_stage_completion rule on rule.game_id = g.id and rule.stage_position = stage.position
  left join lateral (
    select count(*) as required from madzone.game_codes c
    where c.game_id = g.id and c.stage_position = stage.position and not c.is_bonus
  ) codes on true
  where g.id = game
  group by g.id;
  return snapshot || coalesce(route, '{}'::jsonb)
    || jsonb_build_object('snapshotAt', floor(extract(epoch from statement_timestamp()) * 1000));
end;
$$;

create or replace function public.game_operator_team_stages(game uuid, team uuid, stage integer default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform madzone.require_player_profile();
  if not madzone.is_game_operator(game) then raise exception using errcode = '42501', message = 'operator_required'; end if;
  if not exists (select 1 from madzone.game_entries e where e.game_id = game and e.team_id = team and e.locked_at is not null)
    then return null; end if;
  return (with crew as (
    select k.phase, coalesce(p.stage_position, (select min(s.position) from madzone.game_stages s where s.game_id = game)) as position,
      p.finished_at
    from madzone.game_clock(game, statement_timestamp()) k
    left join madzone.room_progress p on p.game_id = game and p.team_id = team
  )
  select coalesce(jsonb_agg(jsonb_build_object('position', s.position, 'title', s.title, 'gate', gate.kind,
    'status', case when removed.stage_position is not null or skipped.removed then 'removed'
      when crew.finished_at is not null or s.position < crew.position then 'done'
      when s.position = crew.position and crew.phase <> 'waiting' then 'active' else 'waiting' end,
    'removalReason', coalesce(removed.reason, skipped.reason),
    'required', counts.required, 'found', counts.found, 'bonus', counts.bonus, 'bonusFound', counts.bonus_found,
    'threshold', coalesce(rule.threshold, counts.required), 'originalThreshold', rule.original_threshold,
    'credits', coalesce(relief.credits, 0), 'skips', actions.skips, 'penalty', actions.penalty,
    'surrendered', actions.surrendered,
    'codes', case when stage is not null then counts.codes end,
    'timeline', case when stage is not null then history.events end
  ) order by s.position), '[]'::jsonb)
  from madzone.game_stages s cross join crew
  left join madzone.game_stage_clock_gates gate on gate.game_id = s.game_id and gate.stage_position = s.position
  left join madzone.game_removed_stages removed on removed.game_id = s.game_id and removed.stage_position = s.position
  left join madzone.game_stage_completion rule on rule.game_id = s.game_id and rule.stage_position = s.position
  left join madzone.game_stage_relief relief on relief.game_id = s.game_id and relief.stage_position = s.position and relief.team_id = team
  left join lateral (
    select true as removed, a.message as reason from madzone.game_audit_events a
    where a.game_id = s.game_id and a.stage_position = s.position and a.team_id = team and a.kind = 'incident_skip'
    order by a.id desc limit 1
  ) skipped on true
  cross join lateral (
    select count(*) filter (where not c.is_bonus) as required, count(f.code) filter (where not c.is_bonus) as found,
      count(*) filter (where c.is_bonus) as bonus, count(f.code) filter (where c.is_bonus) as bonus_found,
      coalesce(jsonb_agg(jsonb_build_object('value', c.code, 'class', case when c.camouflaged then 'N' else c.difficulty end,
        'bonus', c.is_bonus, 'foundBy', p.nickname, 'foundAt', f.found_at) order by c.is_bonus, c.difficulty, c.code)
        filter (where stage is not null), '[]'::jsonb) as codes
    from madzone.game_codes c left join madzone.room_finds f on f.game_id = c.game_id and f.code = c.code and f.team_id = team
    left join public.profiles p on p.id = f.player_id
    where c.game_id = s.game_id and c.stage_position = s.position
  ) counts
  cross join lateral (
    select count(*) filter (where a.kind = 'skip_code') as skips,
      coalesce(sum(a.penalty_seconds),0) as penalty, coalesce(bool_or(a.kind = 'surrender'),false) as surrendered
    from madzone.game_stage_actions a
    where a.game_id = s.game_id and a.stage_position = s.position and a.team_id = team
  ) actions
  left join lateral (
    with relevant as materialized (
      select a.* from madzone.game_audit_events a
      where stage is not null and a.game_id = s.game_id and a.stage_position = s.position
        and (a.team_id = team or (a.team_id is null and a.kind in ('incident_unlock', 'incident_skip', 'incident_threshold')))
        and a.kind in ('stage_opened', 'riddle_solved', 'code_accepted', 'stage_skip_code', 'stage_complete',
          'stage_surrender', 'hint_opened', 'sequenced_hint_opened', 'incident_unlock', 'incident_skip', 'incident_credit',
          'incident_progress_credit', 'incident_threshold')
    ), milestones as (
      (select a.*, 'first_code' as mark from relevant a where kind = 'code_accepted' order by occurred_at, id limit 1)
      union
      (select a.*, 'last_code' as mark from relevant a where kind = 'code_accepted'
        and id <> (select id from relevant where kind = 'code_accepted' order by occurred_at, id limit 1)
        order by occurred_at desc, id desc limit 1)
      union
      (select a.*, null as mark from relevant a where kind in ('stage_opened', 'riddle_solved') order by occurred_at, id limit 4)
      union
      (select a.*, null as mark from relevant a where kind not in ('code_accepted', 'stage_opened', 'riddle_solved')
        order by occurred_at desc, id desc limit 20)
    )
    select coalesce(jsonb_agg(jsonb_build_object('id', id::text, 'at', occurred_at, 'kind', kind,
      'actor', actor_nickname, 'code', code, 'message', message, 'mark', mark) order by occurred_at, id), '[]'::jsonb) events
    from milestones
  ) history on stage is not null
  where s.game_id = game and (stage is null or s.position = stage));
end;
$$;

create or replace function public.game_results_workspace(game uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when result.snapshot->>'state' = 'pending' and madzone.is_game_operator(game)
    then result.snapshot || jsonb_build_object('reviewOpen', exists (
      select 1 from madzone.game_result_revisions revision where revision.game_id = game
    )) else result.snapshot end
  from (select madzone.game_results_workspace(game) as snapshot) result;
$$;
