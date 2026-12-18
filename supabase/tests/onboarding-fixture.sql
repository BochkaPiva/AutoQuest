-- Apply only to the local Supabase test database.
insert into madzone.entry_documents (kind, version, title, body, is_current)
values
  ('privacy', 'e2e', 'Политика конфиденциальности', 'Текст для проверки переходов.', true),
  ('rules', 'e2e', 'Правила сообщества', 'Правила для тестового игрока.', true),
  ('consent', 'e2e', 'Согласие на обработку персональных данных', 'Согласие для тестового игрока.', true)
on conflict (kind, version) do nothing;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at,
  confirmation_token, recovery_token, email_change, email_change_token_new, raw_app_meta_data, raw_user_meta_data)
values ('00000000-0000-0000-0000-000000000000', 'd1150000-0000-4000-8000-000000000201', 'authenticated', 'authenticated',
  'offline-room@example.test', extensions.crypt('local-offline-room-only', extensions.gen_salt('bf')), now(), now(), now(),
  '', '', '', '', '{"provider":"email","providers":["email"]}', '{}')
on conflict (id) do update set created_at = excluded.created_at, updated_at = excluded.updated_at;

insert into madzone.entry_acceptances (player_id, kind, version)
select 'd1150000-0000-4000-8000-000000000201', kind, version from madzone.entry_documents
where is_current and kind in ('rules', 'consent') on conflict do nothing;

insert into public.profiles (id, nickname, home_city)
values ('d1150000-0000-4000-8000-000000000201', 'offline_room_qa', 'omsk')
on conflict (id) do nothing;

insert into madzone.teams (id, name)
values ('d1150000-0000-4000-8000-000000000202', 'Связь · приёмка') on conflict (id) do nothing;

insert into madzone.games (id, city_slug, title, starts_at, registration_closes_at, published)
values ('d1150000-0000-4000-8000-000000000203', 'omsk', 'Контроль связи', now() - interval '1 minute', now() - interval '2 minutes', true)
on conflict (id) do update set starts_at = excluded.starts_at, registration_closes_at = excluded.registration_closes_at;

insert into madzone.game_routes (game_id, duration_minutes)
values ('d1150000-0000-4000-8000-000000000203', 120) on conflict (game_id) do nothing;

insert into madzone.game_author_cities(city_slug, player_id)
values ('omsk', 'd1150000-0000-4000-8000-000000000201') on conflict do nothing;

insert into madzone.game_operators(game_id, user_id)
values ('d1150000-0000-4000-8000-000000000203', 'd1150000-0000-4000-8000-000000000201') on conflict do nothing;

insert into madzone.game_stages (game_id, position, title, task)
values ('d1150000-0000-4000-8000-000000000203', 1, 'Проверка сигнала', 'Найдите контрольные коды.')
on conflict (game_id, position) do nothing;

insert into madzone.second_channels values ('d1150000-0000-4000-8000-000000000203', 1,
  '{"mode":"individual","required":false,"intro":"Проверьте эфир","ending":"Сигнал принят",
    "roles":[{"title":"Радист","text":"Частота","answer":"Волна"}]}') on conflict do nothing;

insert into madzone.game_codes (game_id, stage_position, code)
values ('d1150000-0000-4000-8000-000000000203', 1, 'OF001'),
       ('d1150000-0000-4000-8000-000000000203', 1, 'OF002'),
       ('d1150000-0000-4000-8000-000000000203', 1, 'OF003') on conflict (game_id, code) do nothing;

insert into madzone.game_entries (game_id, team_id, locked_at)
values ('d1150000-0000-4000-8000-000000000203', 'd1150000-0000-4000-8000-000000000202', now())
on conflict (game_id, team_id) do nothing;

insert into madzone.game_starters (game_id, team_id, player_id, is_guest)
values ('d1150000-0000-4000-8000-000000000203', 'd1150000-0000-4000-8000-000000000202',
  'd1150000-0000-4000-8000-000000000201', false) on conflict do nothing;

delete from madzone.room_finds where game_id = 'd1150000-0000-4000-8000-000000000203';
delete from madzone.room_progress where game_id = 'd1150000-0000-4000-8000-000000000203';

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at,
  confirmation_token, recovery_token, email_change, email_change_token_new, raw_app_meta_data, raw_user_meta_data)
values ('00000000-0000-0000-0000-000000000000', 'd1150000-0000-4000-8000-000000000301', 'authenticated', 'authenticated',
  'rating@example.test', extensions.crypt('local-rating-only', extensions.gen_salt('bf')), now(), now(), now(),
  '', '', '', '', '{"provider":"email","providers":["email"]}', '{}')
on conflict (id) do nothing;

insert into madzone.entry_acceptances (player_id, kind, version)
select 'd1150000-0000-4000-8000-000000000301', kind, version from madzone.entry_documents
where is_current and kind in ('rules', 'consent') on conflict do nothing;

insert into public.profiles (id, nickname, home_city)
values ('d1150000-0000-4000-8000-000000000301', 'rating_player_qa', 'omsk')
on conflict (id) do nothing;

insert into madzone.teams (id, name, motto)
values ('d1150000-0000-4000-8000-000000000302', 'Северный патруль', 'Ночные маршруты'),
       ('d1150000-0000-4000-8000-000000000304', 'Дежурный экипаж', null)
on conflict (id) do nothing;

insert into madzone.team_members (user_id, team_id)
values ('d1150000-0000-4000-8000-000000000301', 'd1150000-0000-4000-8000-000000000302')
on conflict (user_id) do nothing;

insert into madzone.games (id, city_slug, title, starts_at, registration_closes_at, published, ranked)
values ('d1150000-0000-4000-8000-000000000303', 'omsk', 'Зимняя смена',
  '2025-12-10 15:00:00+00', '2025-12-10 14:00:00+00', false, true)
on conflict (id) do nothing;

insert into madzone.game_result_snapshots (game_id, city_slug, title, started_at, season_start, ranked, version, confirmed_at)
values ('d1150000-0000-4000-8000-000000000303', 'omsk', 'Зимняя смена',
  '2025-12-10 15:00:00+00', '2025-12-01', true, 0, '2025-12-10 20:00:00+00')
on conflict (game_id) do nothing;

insert into madzone.game_result_teams (game_id, team_id, team_name, place, elapsed_seconds, points)
values ('d1150000-0000-4000-8000-000000000303', 'd1150000-0000-4000-8000-000000000302', 'Северный патруль', 1, 1800, 10),
       ('d1150000-0000-4000-8000-000000000303', 'd1150000-0000-4000-8000-000000000304', 'Дежурный экипаж', 1, 1800, 10)
on conflict (game_id, team_id) do nothing;

-- One player's three codes tie a guest's solved riddle in the same ranked season.
insert into madzone.game_routes (game_id, duration_minutes)
values ('d1150000-0000-4000-8000-000000000303', 90) on conflict do nothing;
insert into madzone.game_entries (game_id, team_id, locked_at)
values ('d1150000-0000-4000-8000-000000000303', 'd1150000-0000-4000-8000-000000000302', '2025-12-10 14:00:00+00')
on conflict do nothing;
insert into madzone.game_starters (game_id, team_id, player_id, is_guest)
values ('d1150000-0000-4000-8000-000000000303','d1150000-0000-4000-8000-000000000302','d1150000-0000-4000-8000-000000000301',false),
       ('d1150000-0000-4000-8000-000000000303','d1150000-0000-4000-8000-000000000302','d1150000-0000-4000-8000-000000000201',true)
on conflict do nothing;
insert into madzone.game_stages (game_id, position, title, task)
values ('d1150000-0000-4000-8000-000000000303', 1, 'Зимняя смена', 'Найдите контрольные коды.') on conflict do nothing;
insert into madzone.game_codes (game_id, stage_position, code, is_bonus)
values ('d1150000-0000-4000-8000-000000000303',1,'RT001',false),
       ('d1150000-0000-4000-8000-000000000303',1,'RT002',false),
       ('d1150000-0000-4000-8000-000000000303',1,'RT003',true) on conflict do nothing;
insert into madzone.room_finds (game_id, team_id, code, player_id, found_at)
select 'd1150000-0000-4000-8000-000000000303','d1150000-0000-4000-8000-000000000302', code,
  'd1150000-0000-4000-8000-000000000301','2025-12-10 15:10:00+00' from unnest(array['RT001','RT002','RT003']) code
on conflict do nothing;
insert into madzone.game_stage_points (game_id, stage_position, point_label, riddle, riddle_answers)
values ('d1150000-0000-4000-8000-000000000303',1,'Депо','Что это за здание?',array['депо']) on conflict do nothing;
insert into madzone.room_riddle_solves (game_id, team_id, stage_position, player_id, solved_at)
values ('d1150000-0000-4000-8000-000000000303','d1150000-0000-4000-8000-000000000302',1,
  'd1150000-0000-4000-8000-000000000201','2025-12-10 15:01:00+00') on conflict do nothing;
