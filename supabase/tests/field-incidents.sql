-- Run against an isolated MADZONE database with psql -v ON_ERROR_STOP=1.
begin;

insert into auth.users (id, email, email_confirmed_at)
values ('d1150000-0000-4000-8000-000000000001', 'incident-dispatch@example.com', now()),
       ('d1150000-0000-4000-8000-000000000002', 'incident-north@example.com', now()),
       ('d1150000-0000-4000-8000-000000000003', 'incident-south@example.com', now());

insert into madzone.entry_acceptances(player_id, kind, version)
select u.id, d.kind, d.version from auth.users u cross join madzone.entry_documents d
where u.email in ('incident-dispatch@example.com', 'incident-north@example.com', 'incident-south@example.com')
  and d.is_current and d.kind in ('rules', 'consent');

insert into public.profiles (id, nickname, home_city)
values ('d1150000-0000-4000-8000-000000000001', 'incident_dispatch', 'omsk'),
       ('d1150000-0000-4000-8000-000000000002', 'incident_north', 'omsk'),
       ('d1150000-0000-4000-8000-000000000003', 'incident_south', 'omsk');

insert into madzone.teams (id, name)
values ('d1150000-0000-4000-8000-000000000011', 'Север · приёмка'),
       ('d1150000-0000-4000-8000-000000000012', 'Юг · приёмка');

insert into madzone.games (id, city_slug, title, starts_at, registration_closes_at, published)
values ('d1150000-0000-4000-8000-000000000020', 'omsk', 'Учебный запуск', now(), now(), true);

insert into madzone.game_routes (game_id, duration_minutes, manual_start)
values ('d1150000-0000-4000-8000-000000000020', 30, true);

insert into madzone.game_stages (game_id, position, title, task)
values ('d1150000-0000-4000-8000-000000000020', 1, 'Старт', 'Сверьтесь с указателем'),
       ('d1150000-0000-4000-8000-000000000020', 3, 'Промежуточный этап', 'Найдите контрольную отметку'),
       ('d1150000-0000-4000-8000-000000000020', 5, 'Финиш', 'Найдите финишный код');

insert into madzone.game_codes (game_id, stage_position, code)
values ('d1150000-0000-4000-8000-000000000020', 1, 'IN001'),
       ('d1150000-0000-4000-8000-000000000020', 3, 'IN002'),
       ('d1150000-0000-4000-8000-000000000020', 5, 'IN003');

insert into madzone.game_stage_points (game_id, stage_position, point_label, latitude, longitude, riddle, riddle_answers)
values ('d1150000-0000-4000-8000-000000000020', 1, 'Учебная точка', 54.99, 73.37, 'Первый цвет сигнала?', array['зелёный']);

insert into madzone.game_entries (game_id, team_id)
values ('d1150000-0000-4000-8000-000000000020', 'd1150000-0000-4000-8000-000000000011'),
       ('d1150000-0000-4000-8000-000000000020', 'd1150000-0000-4000-8000-000000000012');

insert into madzone.game_starters (game_id, team_id, player_id, is_guest)
values ('d1150000-0000-4000-8000-000000000020', 'd1150000-0000-4000-8000-000000000011', 'd1150000-0000-4000-8000-000000000002', false),
       ('d1150000-0000-4000-8000-000000000020', 'd1150000-0000-4000-8000-000000000012', 'd1150000-0000-4000-8000-000000000003', true);

update madzone.game_entries set locked_at = now() where game_id = 'd1150000-0000-4000-8000-000000000020';
insert into madzone.game_operators values ('d1150000-0000-4000-8000-000000000020', 'd1150000-0000-4000-8000-000000000001');
insert into madzone.telegram_connections (player_id, chat_id, label)
values ('d1150000-0000-4000-8000-000000000002', 150001, 'Север · приёмка');

savepoint live_board;
do $$
declare
  run_id uuid := 'd1150000-0000-4000-8000-000000000020';
  north uuid := 'd1150000-0000-4000-8000-000000000011';
  player uuid := 'd1150000-0000-4000-8000-000000000002';
  guest uuid := 'd1150000-0000-4000-8000-000000000003';
  operator uuid := 'd1150000-0000-4000-8000-000000000001';
  live jsonb;
begin
  perform set_config('request.jwt.claim.sub',player::text,true);
  assert not public.game_results_workspace(run_id) ? 'onRoute';
  perform set_config('request.jwt.claim.sub',operator::text,true);
  insert into madzone.game_codes (game_id,stage_position,code) values (run_id,1,'08405');
  assert public.operate_game(run_id,'start',0)='ok';
  update madzone.game_run_control set started_at=statement_timestamp()-interval '1 minute' where game_id=run_id;
  perform set_config('request.jwt.claim.sub',player::text,true);
  live := public.game_results_workspace(run_id);
  assert live->>'ownTeamId'=north::text and live->>'stageCount'='3' and live->>'state'='running';
  assert jsonb_array_length(live->'onRoute')=2 and live#>>'{onRoute,1,place}'='1';
  assert public.submit_game_room_riddle(run_id,1,'зелёный')->>'result'='point_opened';
  assert public.submit_game_room_code(run_id,1,'08405')->>'result'='accepted';
  live := public.game_results_workspace(run_id);
  assert live#>>'{onRoute,0,found}'='1' and live#>>'{onRoute,0,completed}'='0';
  assert live#>>'{onRoute,1,place}'='2' and live::text !~ '08405';
  assert public.submit_game_room_code(run_id,1,'IN001')->>'result'='accepted';
  perform set_config('request.jwt.claim.sub',guest::text,true);
  live := public.game_results_workspace(run_id);
  assert live#>>'{onRoute,0,teamId}'=north::text and live#>>'{onRoute,0,completed}'='1';
  assert live#>>'{onRoute,1,place}'='2' and live::text !~ 'IN001|зелёный|Учебная точка';
  perform set_config('request.jwt.claim.sub',player::text,true);
  assert public.submit_game_room_code(run_id,3,'IN002')->>'result'='accepted';
  assert public.submit_game_room_code(run_id,5,'IN003')->>'result'='accepted';
  perform set_config('request.jwt.claim.sub',guest::text,true);
  live := public.game_results_workspace(run_id);
  assert live#>>'{standings,0,teamId}'=north::text and live#>>'{onRoute,0,place}'='2';
  assert live->>'state'='running' and public.game_result_contribution(run_id) is null;
  assert not exists (select 1 from madzone.game_result_snapshots where game_id=run_id);
  perform set_config('request.jwt.claim.sub','',true);
  live := public.telegram_mini_room(150001,player,run_id,'game_results_workspace','{}');
  assert live->>'ownTeamId'=north::text and live#>>'{standings,0,place}'='1';
  assert not live ?| array['disqualified','canOperate','canConfirm','reviewOpen'];
  perform set_config('request.jwt.claim.sub',operator::text,true);
  assert public.operate_game(run_id,'pause',1)='ok';
  assert public.game_results_workspace(run_id)->>'paused'='true';
  assert public.operate_game(run_id,'finish',2)='ok';
  perform set_config('request.jwt.claim.sub',guest::text,true);
  live := public.game_results_workspace(run_id);
  assert live->>'state'='pending' and not (live#>'{onRoute,0}') ? 'place' and live#>>'{standings,0,place}'='1';
end $$;
rollback to live_board;

savepoint second_channel;
do $$
declare
  run_id uuid := 'd1150000-0000-4000-8000-000000000020';
  north uuid := 'd1150000-0000-4000-8000-000000000011';
  player text := 'd1150000-0000-4000-8000-000000000002';
  guest text := 'd1150000-0000-4000-8000-000000000003';
  operator text := 'd1150000-0000-4000-8000-000000000001';
  live jsonb;
begin
  insert into madzone.second_channels values(run_id,1,
    '{"intro":"listen","first":"alpha-doc","second":"beta-doc","answer":"Radio","ending":"epilogue"}');
  perform set_config('request.jwt.claim.sub',operator,true);
  assert public.operate_game(run_id,'start',0)='ok';
  update madzone.game_run_control set started_at=statement_timestamp()-interval '1 minute' where game_id=run_id;
  perform set_config('request.jwt.claim.sub',player,true);
  assert not (public.game_room(run_id) ? 'channel');
  delete from madzone.game_stage_points where game_id=run_id and stage_position=1;
  assert public.game_room(run_id)#>>'{channel,solo}'='true', public.game_room(run_id)::text;
  update madzone.game_starters set team_id=north where game_id=run_id and player_id=guest::uuid;
  live := public.game_second_channel(run_id,1,'first',0,'');
  assert live#>>'{room,channel,first}'='alpha-doc' and live::text !~ 'beta-doc|epilogue|Radio', live::text;
  assert public.game_second_channel(run_id,1,'answer',1,'Radio')->>'result'='changed';
  perform set_config('request.jwt.claim.sub',guest,true);
  assert public.game_second_channel(run_id,1,'first',0,'')->>'result'='changed';
  live := public.game_second_channel(run_id,1,'second',1,'');
  assert live#>>'{room,channel,second}'='beta-doc' and live::text !~ 'alpha-doc|epilogue|Radio', live::text;
  assert public.game_second_channel(run_id,1,'leave',2,'')->>'result'='ok';
  assert public.game_second_channel(run_id,1,'second',3,'')->>'result'='ok';
  assert public.game_second_channel(run_id,1,'answer',4,'other')->>'result'='wrong';
  update madzone.channel_teams set attempted_at=now()-interval '4 seconds' where game_id=run_id;
  assert public.game_second_channel(run_id,1,'answer',5,' rADio ')->>'result'='ok';
  perform set_config('request.jwt.claim.sub',player,true);
  assert public.game_room(run_id)#>>'{channel,ending}'='epilogue';
  assert public.game_second_channel(run_id,1,'answer',5,'radio')->>'result'='changed';
  assert not exists(select 1 from madzone.room_finds where game_id=run_id);
  assert public.game_second_channel(run_id,3,'first',0,'')->>'result'='closed';
end $$;
rollback to second_channel;

savepoint channel_roles;
do $$
declare
  run_id uuid := 'd1150000-0000-4000-8000-000000000020';
  north uuid := 'd1150000-0000-4000-8000-000000000011';
  player text := 'd1150000-0000-4000-8000-000000000002';
  guest text := 'd1150000-0000-4000-8000-000000000003';
  operator text := 'd1150000-0000-4000-8000-000000000001';
  live jsonb;
begin
  insert into madzone.second_channels values(run_id,1,
    '{"mode":"individual","required":true,"intro":"call","ending":"solved-all",
      "roles":[{"title":"A","text":"alpha-doc","answer":"alpha-key"},
        {"title":"B","text":"beta-doc","answer":"beta-key"},
        {"title":"C","text":"gamma-doc","answer":"gamma-key"}]}');
  insert into madzone.game_stage_completion(game_id,stage_position,threshold,skip_limit,skip_penalty_seconds,
    surrender_seconds,charge_surrender_penalty) values (run_id,1,1,0,0,120,true);
  delete from madzone.game_stage_points where game_id=run_id and stage_position=1;
  perform set_config('request.jwt.claim.sub',operator,true);
  assert public.operate_game(run_id,'start',0)='ok';
  update madzone.game_run_control set started_at=statement_timestamp()-interval '1 minute' where game_id=run_id;
  perform set_config('request.jwt.claim.sub',player,true);
  update madzone.game_starters set team_id=north where game_id=run_id and player_id=guest::uuid;
  live := public.submit_game_room_code(run_id,1,'IN001');
  assert live#>>'{room,stage,completion,channelPending}'='true',live::text;
  assert public.game_stage_respond(run_id,1,'complete',gen_random_uuid())->>'result'='channel_required';
  assert public.game_stage_respond(run_id,1,'surrender',gen_random_uuid())->>'result'='timer_required';
  live := public.game_second_channel(run_id,1,'join:1',0,'');
  assert live::text !~ 'alpha-key|beta-doc|gamma-doc|solved-all' and live::text ~ 'alpha-doc',live::text;
  assert public.game_second_channel(run_id,1,'join:2',1,'')->>'result'='ok';
  assert public.game_second_channel(run_id,1,'join:3',2,'')->>'result'='changed';
  assert public.game_second_channel(run_id,1,'answer:3',2,'gamma-key')->>'result'='changed';
  assert public.game_second_channel(run_id,1,'answer:1',2,'alpha-key')->>'result'='ok';
  assert public.game_second_channel(run_id,1,'answer:2',3,'beta-key')->>'result'='ok';
  assert public.game_stage_respond(run_id,1,'complete',gen_random_uuid())->>'result'='channel_required';
  perform set_config('request.jwt.claim.sub',guest,true);
  assert public.game_second_channel(run_id,1,'join:3',4,'')->>'result'='ok';
  live := public.game_second_channel(run_id,1,'answer:3',5,'gamma-key');
  assert live#>>'{room,channel,ending}'='solved-all' and live::text !~ 'alpha-doc|beta-doc',live::text;
  assert public.game_stage_respond(run_id,1,'complete',gen_random_uuid())->>'result'='ok';
  assert public.game_second_channel(run_id,1,'join:2',6,'')->>'result'='closed';
end $$;
rollback to channel_roles;

savepoint crew_clock_gates;
do $$
declare
  run_id uuid := 'd1150000-0000-4000-8000-000000000020';
  north uuid := 'd1150000-0000-4000-8000-000000000011';
  player text := 'd1150000-0000-4000-8000-000000000002';
  other_player text := 'd1150000-0000-4000-8000-000000000003';
  operator text := 'd1150000-0000-4000-8000-000000000001';
  test_start timestamptz := statement_timestamp() - interval '4 minutes';
  live jsonb;
  held interval;
  elapsed integer;
begin
  delete from madzone.game_stage_points where game_id = run_id and stage_position = 1;
  delete from madzone.game_codes where game_id = run_id and stage_position in (1,5);
  insert into madzone.game_stages(game_id, position, title, task)
    values (run_id,6,'Продолжение','Спроси код у агента'), (run_id,7,'Финиш','Найди последний код');
  insert into madzone.game_stage_clock_gates values
    (run_id,1,'start',' Готов  01 '), (run_id,5,'pause','Очередь'), (run_id,6,'start','Вперёд');
  update madzone.game_routes set intro = 'Вступление маршрута' where game_id = run_id;
  perform set_config('request.jwt.claim.sub', operator, true);
  assert public.operate_game(run_id,'start',0) = 'incomplete_route';
  insert into madzone.game_codes(game_id, stage_position, code) values (run_id,7,'IN007');
  assert public.operate_game(run_id,'start',0) = 'ok';
  -- Put the accepted start in the past so the crews can exercise independent holds.
  update madzone.game_run_control set started_at = test_start where game_id = run_id;

  perform set_config('request.jwt.claim.sub', player, true);
  live := public.game_room(run_id);
  assert live->'stage'->>'clockGate' = 'start';
  assert live->'stage'->>'intro' = 'Вступление маршрута';
  assert live->'crewClock' = '{"elapsedSeconds":0,"state":"waiting"}'::jsonb;
  assert live::text not like '%Готов%';
  assert public.submit_game_room_riddle(run_id,1,'Готов 01')->>'result' = 'incorrect';
  live := public.submit_game_room_riddle(run_id,1,' гОТОВ  01 ');
  assert live->>'result' = 'gate_passed';
  assert live->'room'->'stage'->>'position' = '3';
  assert live->'room'->'crewClock'->>'state' = 'running';
  assert public.submit_game_room_riddle(run_id,1,' Готов  01 ')->>'result' = 'stage_changed';
  assert not exists (select 1 from madzone.room_riddle_solves where game_id = run_id and team_id = north);

  assert public.submit_game_room_code(run_id,3,'IN002')->>'result' = 'accepted';
  assert public.game_room(run_id)->'stage'->>'clockGate' = 'pause';
  perform set_config('request.jwt.claim.sub', operator, true);
  assert public.resolve_game_incident(run_id,gen_random_uuid(),1,'skip',north,5,'Код заглушки') = 'clock_gate';
  perform set_config('request.jwt.claim.sub', player, true);
  live := public.submit_game_room_riddle(run_id,5,'очередь');
  assert live->>'result' = 'gate_passed';
  assert live->'room'->'stage'->>'position' = '6';
  assert live->'room'->'crewClock'->>'state' = 'held';
  perform set_config('request.jwt.claim.sub', other_player, true);
  assert public.game_room(run_id)->'crewClock'->>'state' = 'waiting';
  assert public.submit_game_room_riddle(run_id,1,' Готов  01 ')->>'result' = 'gate_passed';
  assert public.game_room(run_id)->'crewClock'->>'state' = 'running';

  update madzone.game_run_control set paused_at = clock_timestamp() where game_id = run_id;
  perform set_config('request.jwt.claim.sub', player, true);
  assert public.submit_game_room_riddle(run_id,6,'Вперёд')->>'result' = 'paused';
  assert public.game_room(run_id)->'crewClock'->>'state' = 'held';
  -- Move the simulated effective clock forward 30s with 60s of separate global pauses.
  update madzone.room_progress p set crew_held_since = p.crew_held_since - interval '30 seconds'
    where p.game_id = run_id and p.team_id = north;
  update madzone.game_run_control c set started_at = c.started_at - interval '60 seconds',
    paused_at = null, paused_for = interval '60 seconds' where c.game_id = run_id;
  update madzone.room_progress p set crew_held_since = p.crew_held_since - interval '60 seconds'
    where p.game_id = run_id and p.team_id = north;
  select p.crew_held into held from madzone.room_progress p where p.game_id = run_id and p.team_id = north;
  assert public.submit_game_room_riddle(run_id,6,'Вперёд')->>'result' = 'gate_passed';
  select p.crew_held - held into held from madzone.room_progress p where p.game_id = run_id and p.team_id = north;
  assert held between interval '30 seconds' and interval '31 seconds';
  assert public.submit_game_room_code(run_id,7,'IN007')->'room'->>'phase' = 'finished';
  select finished.elapsed_seconds into elapsed
    from madzone.live_game_result_standings(run_id, test_start - interval '60 seconds') finished where finished.team_id = north;
  assert elapsed = (public.game_room(run_id)->'crewClock'->>'elapsedSeconds')::integer;
  assert elapsed < 2;
end;
$$;
rollback to crew_clock_gates;

savepoint stage_interventions;
do $$
declare
  run_id uuid := 'd1150000-0000-4000-8000-000000000020';
  north uuid := 'd1150000-0000-4000-8000-000000000011';
  south uuid := 'd1150000-0000-4000-8000-000000000012';
  player text := 'd1150000-0000-4000-8000-000000000002';
  other_player text := 'd1150000-0000-4000-8000-000000000003';
  operator text := 'd1150000-0000-4000-8000-000000000001';
  request_id uuid := gen_random_uuid();
  route jsonb;
begin
  insert into madzone.game_codes(game_id, stage_position, code)
    values (run_id,1,'IN004'), (run_id,1,'IN005'), (run_id,3,'IN006');
  insert into madzone.game_run_control(game_id, started_at, version) values (run_id, statement_timestamp(), 1);
  perform set_config('request.jwt.claim.sub', player, true);
  assert public.apply_game_stage_relief(run_id,request_id,1,'progress_credit',1,2,'Код повреждён',north) = 'forbidden';
  begin
    perform public.game_operator_team_stages(run_id,south,1);
    raise exception 'participant could read hidden route codes';
  exception when insufficient_privilege then assert sqlerrm = 'operator_required'; end;

  perform set_config('request.jwt.claim.sub', operator, true);
  assert public.apply_game_stage_relief(run_id,request_id,1,'progress_credit',1,2,'Код повреждён',north) = 'no_point';
  assert public.resolve_game_incident(run_id,gen_random_uuid(),1,'unlock',null,1,'Открытие точки') = 'ok';
  perform set_config('request.jwt.claim.sub', player, true);
  assert public.submit_game_room_code(run_id,1,'IN001')->>'result' = 'accepted';
  perform set_config('request.jwt.claim.sub', operator, true);
  assert public.apply_game_stage_relief(run_id,request_id,2,'progress_credit',1,2,'Код повреждён',north) = 'ok';
  assert public.apply_game_stage_relief(run_id,request_id,2,'progress_credit',1,2,'Код повреждён',north) = 'ok';
  assert public.apply_game_stage_relief(run_id,request_id,2,'progress_credit',1,1,'Код повреждён',north) = 'invalid';
  assert public.apply_game_stage_relief(run_id,gen_random_uuid(),3,'progress_credit',1,1,'Лишний зачёт',north) = 'invalid_credit';
  route := public.game_operator_team_stages(run_id,north);
  assert jsonb_array_length(route) = 3 and route->0->>'credits' = '2' and route->0->>'found' = '1';
  assert route->0->'codes' = 'null'::jsonb;
  assert public.game_operator_team_stages(run_id,north,1)->0->'codes'->0->>'foundBy' = 'incident_north';
  assert public.game_operator_team_stages(run_id,south)->0->>'credits' = '0';
  assert (select count(*) from madzone.room_finds f where f.game_id = run_id and f.team_id = north) = 1;
  perform set_config('request.jwt.claim.sub', player, true);
  assert public.game_room(run_id)->'stage'->'completion'->>'credited' = '2';
  assert public.game_stage_respond(run_id,1,'complete',gen_random_uuid())->>'result' = 'ok';
  perform set_config('request.jwt.claim.sub', other_player, true);
  assert not (public.game_room(run_id)->'stage' ? 'completion');
  assert public.submit_game_room_code(run_id,1,'IN001')->>'result' = 'accepted';
  assert public.submit_game_room_code(run_id,1,'IN004')->>'result' = 'accepted';
  assert public.submit_game_room_code(run_id,1,'IN005')->'room'->'stage'->>'position' = '3';

  perform set_config('request.jwt.claim.sub', operator, true);
  assert public.apply_game_stage_relief(run_id,gen_random_uuid(),2,'threshold',3,1,'Код повреждён') = 'stale';
  assert public.apply_game_stage_relief(run_id,gen_random_uuid(),3,'threshold',3,2,'Тот же порог') = 'invalid_threshold';
  assert public.apply_game_stage_relief(run_id,gen_random_uuid(),3,'threshold',3,1,'Код повреждён') = 'ok';
  assert public.game_operator_team_stages(run_id,south,3)->0->>'originalThreshold' = '2';
  assert public.game_operator_team_stages(run_id,north,3)->0->>'threshold' = '1';
  perform set_config('request.jwt.claim.sub', other_player, true);
  assert public.game_room(run_id)->'stage'->'completion'->>'threshold' = '1';
  assert public.submit_game_room_code(run_id,3,'IN002')->>'result' = 'accepted';
  assert public.game_stage_respond(run_id,3,'complete',gen_random_uuid())->'room'->'stage'->>'position' = '5';
  perform set_config('request.jwt.claim.sub', operator, true);
  assert (select count(*) from jsonb_array_elements(public.game_audit_page(run_id)->'entries') a where
    a->>'kind' in ('incident_threshold','incident_progress_credit')) = 2;
end;
$$;
rollback to stage_interventions;

savepoint route_content_checks;
update madzone.game_routes set intro = 'Ночная смена' where game_id = 'd1150000-0000-4000-8000-000000000020';
update madzone.game_stage_points
set exact_answers = array['Зелёный', ' СИГНАЛ  07. ', 'Σ'], map_links = '{"gis":"https://2gis.ru/omsk","yandex":null}'
where game_id = 'd1150000-0000-4000-8000-000000000020' and stage_position = 1;
insert into madzone.game_drafts (id, city_slug, author_id, payload)
values ('d1150000-0000-4000-8000-000000000031', 'omsk', 'd1150000-0000-4000-8000-000000000001', '{}');
insert into madzone.game_media (id, draft_id, stage_id, slot, mime, bytes, ready)
values ('d1150000-0000-4000-8000-000000000032', 'd1150000-0000-4000-8000-000000000031',
  'd1150000-0000-4000-8000-000000000031', 'intro', 'image/png', 50, true);
insert into madzone.stage_media (game_id, position, slot, medium)
values ('d1150000-0000-4000-8000-000000000020', 1, 'intro', 'd1150000-0000-4000-8000-000000000032');
insert into madzone.game_stage_completion values ('d1150000-0000-4000-8000-000000000020', 1, 1, 0, 0, 60, false);
update madzone.game_entries set stage_lead_id = case team_id
  when 'd1150000-0000-4000-8000-000000000011' then 'd1150000-0000-4000-8000-000000000002'::uuid
  else 'd1150000-0000-4000-8000-000000000003'::uuid end
where game_id = 'd1150000-0000-4000-8000-000000000020';
set local role authenticated;
do $$
declare
  run_id uuid := 'd1150000-0000-4000-8000-000000000020';
  room jsonb;
begin
  perform set_config('request.jwt.claim.sub', 'd1150000-0000-4000-8000-000000000002', true);
  room := public.game_room(run_id);
  assert room->>'phase' = 'waiting' and not (room->'stage' ? 'intro');
  assert public.game_media_room(run_id,1,'intro') is null;
end;
$$;
select set_config('request.jwt.claim.sub', 'd1150000-0000-4000-8000-000000000001', true);
select public.operate_game('d1150000-0000-4000-8000-000000000020', 'start', 0);
do $$
declare
  run_id uuid := 'd1150000-0000-4000-8000-000000000020';
  opening_media uuid := 'd1150000-0000-4000-8000-000000000032';
  room jsonb;
begin
  perform set_config('request.jwt.claim.sub', 'd1150000-0000-4000-8000-000000000002', true);
  room := public.game_room(run_id);
  assert room->'stage'->>'intro' = 'Ночная смена';
  assert room->'stage'->'point' = 'null'::jsonb and room::text not like '%2gis.ru%';
  assert public.game_media_room(run_id,1,'intro')->>'id' = opening_media::text;
  assert public.game_media_stream(run_id,1,'intro',opening_media)->>'path' =
    'd1150000-0000-4000-8000-000000000031/' || opening_media::text;
  assert public.game_media_room(run_id,3,'intro') is null;
  assert public.submit_game_room_riddle(run_id, 1, 'зеленый')->>'result' = 'incorrect';
  assert public.submit_game_room_riddle(run_id, 1, 'СИГНАЛ  07.')->>'result' = 'incorrect';
  assert public.submit_game_room_riddle(run_id, 1, ' СИГНАЛ 07. ')->>'result' = 'incorrect';
  assert public.submit_game_room_riddle(run_id, 1, ' сигнал  07. ')->>'result' = 'point_opened';
  assert public.submit_game_room_riddle(run_id, 1, ' сигнал  07. ')->>'result' = 'riddle_solved';
  assert public.game_room(run_id)->'stage'->'point'->'maps'->>'gis' = 'https://2gis.ru/omsk';
  assert public.game_room(run_id)::text not like '%exact_answers%';
  assert public.game_media_room(run_id,1,'intro') is null;
  perform set_config('request.jwt.claim.sub', 'd1150000-0000-4000-8000-000000000003', true);
  assert public.game_room(run_id)->'stage'->'point' = 'null'::jsonb;
  assert public.submit_game_room_riddle(run_id, 1, 'ς')->>'result' = 'point_opened';
  assert public.game_room(run_id)->'stage'->'completion'->>'surrenderRemaining' = '60';
end;
$$;
reset role;
-- Give only the north crew 65 seconds on the point, 20 of them spent on pause.
update madzone.game_run_control set paused_for = interval '20 seconds'
where game_id = 'd1150000-0000-4000-8000-000000000020';
update madzone.room_progress set stage_started_at = clock_timestamp() - interval '65 seconds'
where game_id = 'd1150000-0000-4000-8000-000000000020' and team_id = 'd1150000-0000-4000-8000-000000000011';
update madzone.room_riddle_solves set effective_opened_at = clock_timestamp() - interval '65 seconds'
where game_id = 'd1150000-0000-4000-8000-000000000020' and team_id = 'd1150000-0000-4000-8000-000000000011';
set local role authenticated;
do $$
declare run_id uuid := 'd1150000-0000-4000-8000-000000000020';
begin
  perform set_config('request.jwt.claim.sub', 'd1150000-0000-4000-8000-000000000002', true);
  assert public.game_stage_respond(run_id, 1, 'surrender', gen_random_uuid())->>'result' = 'timer_required';
end;
$$;
reset role;
update madzone.game_run_control set paused_for = interval '0'
where game_id = 'd1150000-0000-4000-8000-000000000020';
set local role authenticated;
do $$
declare run_id uuid := 'd1150000-0000-4000-8000-000000000020';
begin
  perform set_config('request.jwt.claim.sub', 'd1150000-0000-4000-8000-000000000002', true);
  assert public.game_room(run_id)->'stage'->'completion'->>'surrenderPenaltySeconds' = '0';
  assert public.game_stage_respond(run_id, 1, 'surrender', gen_random_uuid())->>'result' = 'ok';
  assert not (public.game_room(run_id) ? 'stagePenaltySeconds');
  perform set_config('request.jwt.claim.sub', 'd1150000-0000-4000-8000-000000000003', true);
  assert public.game_room(run_id)->'stage'->>'position' = '1';
  assert public.game_stage_respond(run_id, 1, 'surrender', gen_random_uuid())->>'result' = 'timer_required';
end;
$$;
rollback to savepoint route_content_checks;

savepoint ranked_protocol;
do $$
declare
  run_id uuid := 'd1150000-0000-4000-8000-000000000020';
  north uuid := 'd1150000-0000-4000-8000-000000000011';
  south uuid := 'd1150000-0000-4000-8000-000000000012';
  player uuid := 'd1150000-0000-4000-8000-000000000002';
  guest uuid := 'd1150000-0000-4000-8000-000000000003';
  operator uuid := 'd1150000-0000-4000-8000-000000000001';
  request_id uuid := gen_random_uuid();
  correction uuid := gen_random_uuid();
  actual_start timestamptz;
  season date;
  board jsonb;
begin
  perform set_config('request.jwt.claim.sub', operator::text, true);
  update madzone.games set ranked = true, starts_at = clock_timestamp() + interval '61 minutes' where id = run_id;
  insert into madzone.team_members(user_id, team_id) values (player, north);
  assert public.operate_game(run_id,'start',0) = 'too_early';
  update madzone.games set starts_at = clock_timestamp() + interval '1 hour' where id = run_id;
  insert into madzone.game_codes(game_id, stage_position, code, is_bonus)
    select run_id, 3, 'ADD0' || n, n = 7 from generate_series(1,7) n;
  insert into madzone.game_stage_completion
    (game_id, stage_position, threshold, skip_limit, skip_penalty_seconds, surrender_seconds)
    values (run_id, 3, 6, 1, 60, 125);
  assert public.operate_game(run_id,'start',0) = 'ok';
  assert public.operate_game(run_id,'start',0) = 'stale';
  assert public.confirm_game_results(run_id,1) = 'not_finished';
  update madzone.game_run_control set started_at = clock_timestamp() - interval '12 minutes'
    where game_id = run_id returning started_at into actual_start;
  season := madzone.game_season_start((actual_start at time zone 'Asia/Omsk')::date);
  assert madzone.game_season_start(('2026-02-28 18:01Z'::timestamptz at time zone 'Asia/Omsk')::date) = date '2026-03-01';

  perform set_config('request.jwt.claim.sub', player::text, true);
  assert public.submit_game_room_riddle(run_id,1,'зелёный')->>'result' = 'point_opened';
  assert public.submit_game_room_code(run_id,1,'IN001')->>'result' = 'accepted';
  assert public.submit_game_room_code(run_id,3,'ADD07')->>'result' = 'bonus';
  assert public.game_stage_respond(run_id,3,'skip_code',request_id)->>'result' = 'ok';
  assert public.game_stage_respond(run_id,3,'skip_code',request_id)->>'result' = 'ok';
  assert public.game_stage_respond(run_id,3,'skip_code',gen_random_uuid())->>'result' = 'skip_limit';
  assert public.game_stage_respond(run_id,3,'surrender',gen_random_uuid())->>'result' = 'timer_required';
  perform set_config('request.jwt.claim.sub', operator::text, true);
  assert public.resolve_game_incident(run_id,gen_random_uuid(),1,'skip',null,1,'Загадка снята') = 'ok';
  assert public.resolve_game_incident(run_id,gen_random_uuid(),2,'credit',north,3,'Фото кода','IN002',player) = 'ok';
  assert public.apply_game_stage_relief(run_id,gen_random_uuid(),3,'progress_credit',3,1,'Утеряна метка',north) = 'ok';
  assert public.apply_game_stage_relief(run_id,gen_random_uuid(),4,'threshold',3,5,'Закрыт вход') = 'ok';
  update madzone.room_progress set stage_started_at = actual_start + interval '1 minute'
    where game_id = run_id and team_id = north;
  perform set_config('request.jwt.claim.sub', player::text, true);
  -- The bonus gives XP only. One real code, one skip and one credit count towards the threshold.
  assert public.game_room(run_id)->'stage'->'completion' @>
    '{"threshold":5,"found":1,"skipped":1,"credited":1,"surrenderPenaltySeconds":50}';
  request_id := gen_random_uuid();
  assert public.game_stage_respond(run_id,3,'surrender',request_id)->>'result' = 'ok';
  assert public.game_stage_respond(run_id,3,'surrender',request_id)->>'result' = 'ok';
  assert public.submit_game_room_code(run_id,5,'IN003')->>'result' = 'accepted';
  perform set_config('request.jwt.claim.sub', operator::text, true);
  assert public.resolve_game_incident(run_id,gen_random_uuid(),5,'skip',south,3,'Индивидуальный пропуск') = 'ok';
  perform set_config('request.jwt.claim.sub', guest::text, true);
  assert public.submit_game_room_code(run_id,5,'IN003')->>'result' = 'accepted';
  -- Pin only the effective finish instants, keeping penalties, submissions and moderation real.
  update madzone.room_progress set stage_started_at = actual_start +
    case team_id when north then interval '600.1 seconds' else interval '650.9 seconds' end
    where game_id = run_id;
  assert public.confirm_game_results(run_id,6) = 'forbidden';
  perform set_config('request.jwt.claim.sub', operator::text, true);
  assert public.resolve_game_incident(run_id,correction,6,'time',north,null,'Задержка',null,null,-60) = 'ok';
  assert public.operate_game(run_id,'pause',7) = 'ok';
  assert public.operate_game(run_id,'finish',8) = 'ok';
  board := public.game_results_workspace(run_id);
  assert board->'standings' @> '[{"timeAdjustment":-60,"elapsedSeconds":650,"place":1,"stagePenaltySeconds":110,
    "skippedCodes":1,"surrenderPenaltySeconds":50,"surrenderedStages":1},{"timeAdjustment":0,"elapsedSeconds":650,"place":1}]';
  assert public.resolve_game_incident(run_id,gen_random_uuid(),9,'disqualify',north,null,'Решение судьи') = 'ok';
  assert public.resolve_game_incident(run_id,correction,6,'time',north,null,'Задержка',null,null,-60) = 'ok';
  assert public.resolve_game_incident(run_id,gen_random_uuid(),10,'time',north,null,'Новая поправка',null,null,0) = 'disqualified';
  perform set_config('request.jwt.claim.sub', guest::text, true);
  board := public.game_results_workspace(run_id);
  assert jsonb_array_length(board->'standings')=1 and board#>>'{standings,0,teamId}'=south::text;
  assert board::text !~ 'Решение судьи' and board->'onRoute'='[]'::jsonb;
  assert public.game_result_contribution(run_id) is null;
  perform set_config('request.jwt.claim.sub', operator::text, true);
  assert public.confirm_game_results(run_id,10) = 'ok';
  assert public.confirm_game_results(run_id,10) = 'already_confirmed';
  assert (select xp from madzone.player_lifetime_progress(player)) = 0;
  assert (select xp from madzone.player_lifetime_progress(guest)) = 60;
  perform set_config('request.jwt.claim.sub', player::text, true);
  assert public.season_team_ranking('omsk',season)->'own' = 'null'::jsonb;
  assert public.game_result_contribution(run_id) @> '{"members":[{"codes":0,"bonuses":0}],"riddles":[]}';
  assert public.game_results_workspace(run_id)->'disqualified'->0->>'reason' = 'Решение судьи';
  perform set_config('request.jwt.claim.sub', guest::text, true);
  assert public.game_results_workspace(run_id)->'disqualified'->0->'reason' = 'null'::jsonb;
  assert public.reopen_game_results(run_id,10,gen_random_uuid(),'Пересмотр') = 'forbidden';
  perform set_config('request.jwt.claim.sub', operator::text, true);
  request_id := gen_random_uuid();
  assert public.reopen_game_results(run_id,10,request_id,'Пересмотр') = 'ok';
  assert public.reopen_game_results(run_id,10,request_id,'Пересмотр') = 'ok';
  -- A reopened protocol temporarily removes places, not accepted finds or a real finish.
  assert (select xp from madzone.player_lifetime_progress(guest)) = 60;
  assert public.game_results_workspace(run_id)->>'reviewOpen' = 'true';
  assert public.resolve_game_incident(run_id,gen_random_uuid(),11,'reinstate',north,null,'Решение отменено') = 'ok';
  assert public.confirm_game_results(run_id,12) = 'ok';
  assert (select count(*) from madzone.game_result_teams where game_id = run_id
    and elapsed_seconds = 650 and place = 1 and points = 10) = 2;
  assert (select snapshot->'protocol'->'disqualified'->0->>'reason' from madzone.game_result_revisions
    where game_id = run_id) = 'Решение судьи';
  -- The withdrawn first stage retains one personal riddle and find (40 XP).
  assert (select xp from madzone.player_lifetime_progress(player)) = 120;
  assert (select xp from madzone.player_lifetime_progress(guest)) = 60;
  delete from madzone.game_operators where game_id = run_id and user_id = operator;
  assert public.game_results_workspace(run_id) is null;
  assert public.game_result_contribution(run_id) is null;
  assert public.reopen_game_results(run_id,12,gen_random_uuid(),'Отозванное назначение') = 'forbidden';
  perform set_config('request.jwt.claim.sub', player::text, true);
  board := public.game_result_contribution(run_id);
  assert board @> '{"members":[{"codes":2,"bonuses":1}],"riddles":[],
    "decisions":[{"kind":"incident_threshold"},{"kind":"incident_progress_credit"},{"kind":"incident_credit"}]}';
  assert public.season_player_ranking('omsk',season)->'own' @> '{"points":3,"codes":3,"riddles":0}';
  assert public.season_player_ranking('novosibirsk',season)->'own' = 'null'::jsonb;
  assert public.season_team_ranking('omsk',season)->'own' @> '{"points":10}';
  update madzone.teams set captain_id = player where id = north;
  assert public.team_profile()->>'finishes' = '1';
  assert public.manage_team(gen_random_uuid(), north, 'edit_card', motto => '{"cover":"night","title":"signal"}') = 'ok';
  assert public.team_profile()->>'title' = 'signal';
  assert public.manage_team(gen_random_uuid(), north, 'edit_card', motto => '{"cover":"night","title":null}') = 'ok';
  assert public.team_profile()->'title' = 'null'::jsonb;
  assert public.season_team_ranking('novosibirsk',season)->'own' = 'null'::jsonb;
  perform set_config('request.jwt.claim.sub', guest::text, true);
  assert public.season_player_ranking('omsk',season)->'own' @> '{"points":1,"codes":1,"riddles":0}';
  assert public.season_team_ranking('omsk',season)->'own' = 'null'::jsonb;
end;
$$;
rollback to savepoint ranked_protocol;

savepoint expired_without_finishers;
do $$
declare
  run_id uuid := 'd1150000-0000-4000-8000-000000000020';
  player uuid := 'd1150000-0000-4000-8000-000000000002';
  operator uuid := 'd1150000-0000-4000-8000-000000000001';
  season date;
begin
  -- A delayed manual start retains the full duration, even across a season boundary.
  update madzone.games set ranked = true, starts_at = statement_timestamp() - interval '100 days',
    registration_closes_at = statement_timestamp() - interval '101 days' where id = run_id;
  perform set_config('request.jwt.claim.sub', operator::text, true);
  assert public.operate_game(run_id,'start',0) = 'ok';
  assert (select deadline - started_at from madzone.game_clock(run_id, clock_timestamp())) = interval '30 minutes';
  perform set_config('request.jwt.claim.sub', player::text, true);
  assert public.submit_game_room_riddle(run_id,1,'зелёный')->>'result' = 'point_opened';
  assert public.submit_game_room_code(run_id,1,'IN001')->>'result' = 'accepted';
  update madzone.game_run_control set started_at = statement_timestamp() - interval '31 minutes' where game_id = run_id
    returning madzone.game_season_start((started_at at time zone 'Asia/Omsk')::date) into season;
  assert public.submit_game_room_code(run_id,3,'IN002')->>'result' = 'ended';
  assert public.game_results_workspace(run_id) @> '{"state":"pending","canConfirm":false,"standings":[]}';
  perform set_config('request.jwt.claim.sub', operator::text, true);
  assert public.game_results_workspace(run_id) @> '{"state":"pending","canConfirm":true,"standings":[]}';
  assert public.confirm_game_results(run_id,1) = 'ok';
  assert (select season_start from madzone.game_result_snapshots where game_id = run_id) = season;
  assert not exists (select 1 from madzone.game_result_teams where game_id = run_id);
  assert (select xp from madzone.player_lifetime_progress(player)) = 40;
  perform set_config('request.jwt.claim.sub', player::text, true);
  assert public.game_result_contribution(run_id) @> '{"members":[{"codes":1}],"riddles":[{"stage":1}]}';
  assert public.season_player_ranking('omsk',season)->'own' @> '{"points":4,"codes":1,"riddles":1}';
end;
$$;
rollback to savepoint expired_without_finishers;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'd1150000-0000-4000-8000-000000000001', true);
select public.operate_game('d1150000-0000-4000-8000-000000000020', 'start', 0);

savepoint notice_checks;

do $$
declare
  run_id uuid := 'd1150000-0000-4000-8000-000000000020';
  delivery uuid := gen_random_uuid();
  team uuid := 'd1150000-0000-4000-8000-000000000011';
begin
  assert not has_function_privilege('authenticated', 'public.claim_telegram_notice_jobs(integer)', 'execute');
  assert public.dispatch_game_notice(run_id, 1, delivery, 'Подсказка Северу', 'hint', team, null, true) = 'ok';
  assert public.dispatch_game_notice(run_id, 1, delivery, 'Подсказка Северу', 'hint', team, null, true) = 'ok';
  assert (public.game_telegram_delivery(run_id)->0->>'pending')::integer = 1;
end;
$$;

set local role service_role;
do $$
declare claimed record;
begin
  assert public.reserve_telegram_start(150001, 1, now())->>'game' = 'd1150000-0000-4000-8000-000000000020';
  assert public.reserve_telegram_start(150002, 2, now())->>'state' = 'new';
  select * into strict claimed from public.claim_telegram_notice_jobs();
  assert claimed.chat = '150001' and claimed.message = 'Подсказка Северу';
  assert not exists (select 1 from public.claim_telegram_notice_jobs());
  assert not public.finish_telegram_notice_job(claimed.job::bigint, gen_random_uuid(), 'sent');
  assert public.finish_telegram_notice_job(claimed.job::bigint, claimed.lease, 'retry', 40);
  assert not exists (select 1 from public.claim_telegram_notice_jobs());
end;
$$;

rollback to savepoint notice_checks;

savepoint automatic_notice_checks;
reset role;
do $$
declare
  run_id uuid := 'd1150000-0000-4000-8000-000000000020';
  north_player text := 'd1150000-0000-4000-8000-000000000002';
  south_player text := 'd1150000-0000-4000-8000-000000000003';
  worker record;
begin
  assert not has_function_privilege('authenticated', 'public.can_send_telegram_notice(bigint,uuid)', 'execute');
  perform set_config('request.jwt.claim.sub', south_player, true);
  assert public.set_game_telegram_preference(run_id, true)->'telegramNotice' = '{"enabled":false,"available":false}'::jsonb;
  perform set_config('request.jwt.claim.sub', north_player, true);
  assert public.set_game_telegram_preference(run_id, true)->'telegramNotice' = '{"enabled":true,"available":true}'::jsonb;
  assert public.submit_game_room_riddle(run_id, 1, 'зелёный')->>'result' = 'point_opened';
  assert public.submit_game_room_riddle(run_id, 1, 'зелёный')->>'result' = 'riddle_solved';
  update madzone.telegram_notice_jobs set due_at = statement_timestamp() where game_id = run_id and audit_id is not null;
  select * into strict worker from public.claim_telegram_notice_jobs();
  assert worker.kind = 'riddle_solved' and worker.chat = '150001';
  assert public.can_send_telegram_notice(worker.job::bigint,worker.lease);
  assert not exists (select 1 from public.claim_telegram_notice_jobs());
  assert public.set_game_telegram_preference(run_id,false)->'telegramNotice'->>'enabled' = 'false';
  assert not public.can_send_telegram_notice(worker.job::bigint,worker.lease);
  assert public.finish_telegram_notice_job(worker.job::bigint,worker.lease,'cancelled');
  perform set_config('request.jwt.claim.sub', 'd1150000-0000-4000-8000-000000000001', true);
  assert public.set_game_telegram_preference(run_id,true) is null;
  assert public.operate_game(run_id,'pause',1) = 'ok';
  assert not exists (select 1 from public.claim_telegram_notice_jobs());
end;
$$;
rollback to savepoint automatic_notice_checks;

savepoint push_notice_checks;
reset role;
do $$
declare
  run_id uuid := 'd1150000-0000-4000-8000-000000000020';
  device uuid := gen_random_uuid();
  endpoint text := 'https://fcm.googleapis.com/fcm/send/local-push-test';
  push_key text := 'B' || repeat('A',86);
  push_auth text := repeat('A',22);
  claimed jsonb;
  job jsonb;
begin
  assert not has_function_privilege('authenticated', 'public.claim_game_push_jobs(integer)', 'execute');
  perform set_config('request.jwt.claim.sub', 'd1150000-0000-4000-8000-000000000001', true);
  assert not public.set_game_push_preference(run_id, device, true, endpoint, push_key, push_auth);
  perform set_config('request.jwt.claim.sub', 'd1150000-0000-4000-8000-000000000002', true);
  assert public.set_game_push_preference(run_id, device, true, endpoint, push_key, push_auth);
  assert public.set_game_push_preference(run_id, device, true, endpoint, push_key, push_auth);
  assert public.game_push_enabled(run_id, device);
  assert public.set_game_telegram_preference(run_id, true)->'telegramNotice'->>'enabled' = 'true';
  perform set_config('request.jwt.claim.sub', 'd1150000-0000-4000-8000-000000000003', true);
  assert not public.game_push_enabled(run_id, device);
  assert not public.set_game_push_preference(run_id, device, true, endpoint || '-other', push_key, push_auth);
  assert public.submit_game_room_riddle(run_id, 1, 'зелёный')->>'result' = 'point_opened';
  perform set_config('request.jwt.claim.sub', 'd1150000-0000-4000-8000-000000000002', true);
  assert public.submit_game_room_riddle(run_id, 1, 'зелёный')->>'result' = 'point_opened';
  assert public.submit_game_room_riddle(run_id, 1, 'зелёный')->>'result' = 'riddle_solved';
  update madzone.game_push_jobs set due_at = statement_timestamp() where game_id = run_id;
  claimed := public.claim_game_push_jobs(12);
  assert jsonb_array_length(claimed) = 1;
  job := claimed->0;
  assert job->>'kind' = 'riddle_solved' and job->>'device' = device::text;
  assert public.can_send_game_push((job->>'audit')::bigint, device, (job->>'lease')::uuid, endpoint);
  assert public.set_game_push_preference(run_id, device, false);
  assert not public.can_send_game_push((job->>'audit')::bigint, device, (job->>'lease')::uuid, endpoint);
  assert public.game_room(run_id)->'telegramNotice'->>'enabled' = 'true';
  assert public.set_game_push_preference(run_id, device, true, endpoint, push_key, push_auth);
  perform set_config('request.jwt.claim.sub', 'd1150000-0000-4000-8000-000000000001', true);
  assert public.operate_game(run_id,'pause',1) = 'ok';
  assert public.operate_game(run_id,'resume',2) = 'ok';
  update madzone.game_push_jobs set due_at = statement_timestamp() where game_id = run_id;
  claimed := public.claim_game_push_jobs(12);
  assert jsonb_array_length(claimed) = 1;
  job := claimed->0;
  assert job->>'kind' = 'resume';
  perform public.finish_game_push_job((job->>'audit')::bigint, device, gen_random_uuid(), 'gone', endpoint);
  perform set_config('request.jwt.claim.sub', 'd1150000-0000-4000-8000-000000000002', true);
  assert public.game_push_enabled(run_id, device);
  perform public.finish_game_push_job((job->>'audit')::bigint, device, (job->>'lease')::uuid, 'gone', endpoint);
  assert not public.game_push_enabled(run_id, device);
end;
$$;
rollback to savepoint push_notice_checks;

do $$
declare
  game_id uuid := 'd1150000-0000-4000-8000-000000000020';
  operator text := 'd1150000-0000-4000-8000-000000000001';
  north uuid := 'd1150000-0000-4000-8000-000000000011';
  south uuid := 'd1150000-0000-4000-8000-000000000012';
  north_player uuid := 'd1150000-0000-4000-8000-000000000002';
  south_player uuid := 'd1150000-0000-4000-8000-000000000003';
  request_id uuid := gen_random_uuid();
  page jsonb;
begin
  perform set_config('request.jwt.claim.sub', north_player::text, true);
  assert public.resolve_game_incident(game_id, request_id, 0, 'skip', north, 1, 'Отмена') = 'forbidden';
  perform set_config('request.jwt.claim.sub', operator, true);
  assert public.resolve_game_incident(game_id, request_id, 1, 'unlock', north, 1, 'Нужна точка') = 'ok';
  assert public.resolve_game_incident(game_id, request_id, 1, 'unlock', north, 1, 'Нужна точка') = 'ok';
  assert public.resolve_game_incident(game_id, request_id, 1, 'unlock', north, 1, 'Другая причина') = 'invalid';
  assert public.resolve_game_incident(game_id, gen_random_uuid(), 1, 'skip', north, 1, 'Устаревший пульт') = 'stale';
  assert public.game_operation_workspace(game_id)->>'version' = '2';
  perform set_config('request.jwt.claim.sub', north_player::text, true);
  assert public.game_room(game_id)->'stage'->'point'->>'label' = 'Учебная точка';
  perform set_config('request.jwt.claim.sub', south_player::text, true);
  assert public.game_room(game_id)->'stage'->'point' = 'null'::jsonb;
  assert public.submit_game_room_code(game_id, 1, 'IN001')->>'result' = 'riddle_required';

  perform set_config('request.jwt.claim.sub', operator, true);
  assert public.resolve_game_incident(game_id, gen_random_uuid(), 2, 'credit', north, 1, 'Принят по связи', 'IN001', south_player) = 'invalid_player';
  assert public.resolve_game_incident(game_id, gen_random_uuid(), 2, 'credit', north, 1, 'Принят по связи', 'IN001', north_player) = 'ok';
  assert public.operate_game(game_id, 'pause', 3) = 'ok';
  assert public.resolve_game_incident(game_id, gen_random_uuid(), 4, 'skip', null, 3, 'Точка недоступна') = 'ok';
  assert public.operate_game(game_id, 'resume', 5) = 'ok';
  perform set_config('request.jwt.claim.sub', north_player::text, true);
  assert public.game_room(game_id)->'stage'->>'position' = '5';
  assert public.game_room(game_id)->'incident'->>'kind' = 'incident_skip';
  assert public.submit_game_room_code(game_id, 1, 'IN001')->>'result' = 'duplicate';
  assert public.submit_game_room_code(game_id, 5, 'IN003')->>'result' = 'accepted';
  perform set_config('request.jwt.claim.sub', south_player::text, true);
  assert public.game_room(game_id)->'stage'->>'position' = '1';

  perform set_config('request.jwt.claim.sub', operator, true);
  assert public.resolve_game_incident(game_id, gen_random_uuid(), 6, 'disqualify', south, null, 'Разбирательство') = 'ok';
  perform set_config('request.jwt.claim.sub', south_player::text, true);
  assert public.game_room(game_id)->>'phase' = 'disqualified';
  assert public.game_room_history(game_id) is null;
  assert public.submit_game_room_code(game_id, 1, 'IN001')->>'result' = 'disqualified';
  assert public.submit_game_room_riddle(game_id, 1, 'зелёный')->>'result' = 'disqualified';
  perform set_config('request.jwt.claim.sub', operator, true);
  assert public.resolve_game_incident(game_id, gen_random_uuid(), 7, 'reinstate', south, null, 'Спор разрешён') = 'ok';
  assert public.resolve_game_incident(game_id, gen_random_uuid(), 8, 'time', north, null, 'Корректировка', null, null, 600) = 'ok';
  perform set_config('request.jwt.claim.sub', south_player::text, true);
  assert public.submit_game_room_riddle(game_id, 1, '  ЗЕЛЕНЫЙ  ')->>'result' = 'point_opened';
  assert public.submit_game_room_code(game_id, 1, 'IN001')->'room'->'stage'->>'position' = '5';
  assert public.submit_game_room_code(game_id, 5, 'IN003')->>'result' = 'accepted';

  perform set_config('request.jwt.claim.sub', operator, true);
  assert public.operate_game(game_id, 'finish', 9) = 'ok';
  assert public.game_results_workspace(game_id)->'standings'->0->>'teamId' = south::text;
  assert public.resolve_game_incident(game_id, gen_random_uuid(), 10, 'disqualify', south, null, 'Итоговое решение') = 'ok';
  assert public.confirm_game_results(game_id, 10) = 'stale';
  assert public.confirm_game_results(game_id, 11) = 'ok';
  assert public.resolve_game_incident(game_id, gen_random_uuid(), 11, 'reinstate', south, null, 'Позднее изменение') = 'confirmed';
  assert public.game_results_workspace(game_id)->'standings'->0->>'teamId' = north::text;
  assert public.game_results_workspace(game_id)->'disqualified'->0->>'reason' = 'Итоговое решение';
  assert public.reopen_game_results(game_id, 11, request_id, 'Пересмотр решения') = 'ok';
  assert public.reopen_game_results(game_id, 11, request_id, 'Пересмотр решения') = 'ok';
  assert public.game_results_workspace(game_id)->>'state' = 'pending';
  assert public.resolve_game_incident(game_id, gen_random_uuid(), 12, 'reinstate', south, null, 'Ошибка подтверждена') = 'ok';
  assert public.confirm_game_results(game_id, 13) = 'ok';
  assert public.game_results_workspace(game_id)->'standings'->0->>'teamId' = south::text;
  page := public.game_audit_page(game_id);
  assert (select count(*) from jsonb_array_elements(page->'entries') a where a->>'kind' = 'incident_unlock') = 1;
  assert (select count(*) from jsonb_array_elements(page->'entries') a where a->>'kind' = 'incident_credit') = 1;
  perform set_config('request.jwt.claim.sub', north_player::text, true);
  assert jsonb_array_length(public.game_results_workspace(game_id)->'disqualified') = 0;
end;
$$;

rollback;
