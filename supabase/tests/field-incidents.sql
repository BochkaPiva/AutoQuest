-- Run against an isolated MADZONE database with psql -v ON_ERROR_STOP=1.
begin;

insert into auth.users (id, email, email_confirmed_at)
values ('d1150000-0000-4000-8000-000000000001', 'incident-dispatch@example.com', now()),
       ('d1150000-0000-4000-8000-000000000002', 'incident-north@example.com', now()),
       ('d1150000-0000-4000-8000-000000000003', 'incident-south@example.com', now());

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
  assert public.submit_game_room_code(game_id, 1, 'IN001')->>'result' = 'disqualified';
  assert public.submit_game_room_riddle(game_id, 1, 'зелёный')->>'result' = 'disqualified';
  perform set_config('request.jwt.claim.sub', operator, true);
  assert public.resolve_game_incident(game_id, gen_random_uuid(), 7, 'reinstate', south, null, 'Спор разрешён') = 'ok';
  assert public.resolve_game_incident(game_id, gen_random_uuid(), 8, 'time', north, null, 'Корректировка', null, null, 600) = 'ok';
  perform set_config('request.jwt.claim.sub', south_player::text, true);
  assert public.submit_game_room_riddle(game_id, 1, 'зелёный')->>'result' = 'point_opened';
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
