-- The builder validates a separate answer for clock gates. Only regular stages require search codes.
create or replace function madzone.operate_game_for_audience(p_game uuid, p_action text, p_version integer,
  p_message text, p_team uuid, p_stage integer, p_notice_kind text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  event madzone.games;
  run madzone.game_run_control;
  clock record;
  acted_at timestamptz;
  message_text text;
begin
  if actor is null or not madzone.is_game_operator(p_game) then return 'forbidden'; end if;
  if p_action is null or p_action not in ('start', 'pause', 'resume', 'finish', 'announce') then return 'invalid'; end if;
  if p_action <> 'announce' and (p_team is not null or p_stage is not null or p_notice_kind is distinct from 'hint') then
    return 'invalid_audience';
  end if;
  perform 1 from madzone.game_routes where game_id = p_game for update;
  if not found then return 'unavailable'; end if;
  -- Taking a lock on the assignment makes revocation ordered with in-flight commands.
  perform 1 from madzone.game_operators where game_id = p_game and user_id = actor for key share;
  if not found then return 'forbidden'; end if;
  select * into event from madzone.games where id = p_game and published for share;
  if not found then return 'unavailable'; end if;

  acted_at := clock_timestamp();
  select * into clock from madzone.game_clock(p_game, acted_at);
  if p_version is distinct from clock.version then return 'stale'; end if;

  select * into run from madzone.game_run_control where game_id = p_game;
  if not found then
    run.game_id := p_game;
    run.started_at := clock.started_at;
    run.paused_for := interval '0';
  end if;
  run.version := clock.version + 1;

  case p_action
    when 'start' then
      if clock.phase <> 'waiting' then return 'invalid_state'; end if;
      if event.registration_closes_at > acted_at then return 'registration_open'; end if;
      if not exists (select 1 from madzone.game_starters where game_id = p_game) then return 'no_teams'; end if;
      if not exists (select 1 from madzone.game_stages where game_id = p_game) or exists (
        select 1 from madzone.game_stages s where s.game_id = p_game
          and not exists (select 1 from madzone.game_stage_clock_gates gate
            where gate.game_id = s.game_id and gate.stage_position = s.position)
          and not exists (select 1 from madzone.game_codes c
            where c.game_id = s.game_id and c.stage_position = s.position and not c.is_bonus)
      ) then return 'incomplete_route'; end if;
      run.started_at := acted_at;
    when 'pause' then
      if clock.phase <> 'active' then return 'invalid_state'; end if;
      run.paused_at := acted_at;
    when 'resume' then
      if clock.phase <> 'paused' then return 'invalid_state'; end if;
      run.paused_for := run.paused_for + (acted_at - run.paused_at);
      run.paused_at := null;
    when 'finish' then
      if clock.phase not in ('active', 'paused') then return 'invalid_state'; end if;
      if run.paused_at is not null then run.paused_for := run.paused_for + (acted_at - run.paused_at); end if;
      run.paused_at := null;
      run.ended_at := acted_at;
    when 'announce' then
      if clock.phase not in ('active', 'paused') then return 'invalid_state'; end if;
      if p_notice_kind is null or p_notice_kind not in ('message', 'hint') or num_nonnulls(p_team, p_stage) > 1
        or (p_team is not null and not exists (
          select 1 from madzone.game_starters s where s.game_id = p_game and s.team_id = p_team
        )) or (p_stage is not null and not exists (
          select 1 from madzone.game_stages s where s.game_id = p_game and s.position = p_stage
        )) then return 'invalid_audience'; end if;
      message_text := btrim(p_message, E' \t\r\n');
      if message_text is null or char_length(message_text) not between 1 and 500 then return 'invalid_message'; end if;
  end case;

  insert into madzone.game_run_control (game_id, started_at, paused_at, ended_at, paused_for, version)
    values (p_game, run.started_at, run.paused_at, run.ended_at, run.paused_for, run.version)
  on conflict (game_id) do update set started_at = excluded.started_at, paused_at = excluded.paused_at,
    ended_at = excluded.ended_at, paused_for = excluded.paused_for, version = excluded.version;
  insert into madzone.game_operation_log (game_id, version, actor_id, action, message, performed_at,
    audience_team, audience_stage, notice_kind)
    values (p_game, run.version, actor, p_action, message_text, acted_at, p_team, p_stage, p_notice_kind);
  return 'ok';
end;
$$;
