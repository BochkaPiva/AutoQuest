-- Local fixture for tests/e2e/telegram-mini.spec.ts.
insert into madzone.entry_documents (kind, version, title, body, is_current)
select d.kind, 'mini-e2e', d.title, 'Текст для локального теста Mini App.', true
from (values ('rules', 'Правила сообщества'), ('consent', 'Согласие на обработку персональных данных')) d(kind, title)
where not exists (select 1 from madzone.entry_documents e where e.kind = d.kind and e.is_current)
on conflict (kind, version) do nothing;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at,
  confirmation_token, recovery_token, email_change, email_change_token_new, raw_app_meta_data, raw_user_meta_data)
values
  ('00000000-0000-0000-0000-000000000000', 'd1150000-0000-4000-8000-000000000801', 'authenticated', 'authenticated',
    'mini-player@example.test', extensions.crypt('local-mini-player-only', extensions.gen_salt('bf')), now(), now(), now(),
    '', '', '', '', '{"provider":"email","providers":["email"]}', '{}'),
  ('00000000-0000-0000-0000-000000000000', 'd1150000-0000-4000-8000-000000000802', 'authenticated', 'authenticated',
    'mini-observer@example.test', null, now(), now(), now(), '', '', '', '', '{}', '{}')
on conflict (id) do nothing;

insert into madzone.entry_acceptances (player_id, kind, version)
select u.id, d.kind, d.version
from auth.users u cross join madzone.entry_documents d
where u.id in ('d1150000-0000-4000-8000-000000000801', 'd1150000-0000-4000-8000-000000000802')
  and d.is_current and d.kind in ('rules', 'consent')
on conflict do nothing;

insert into public.profiles (id, nickname, home_city)
values ('d1150000-0000-4000-8000-000000000801', 'mini_player_qa', 'omsk'),
  ('d1150000-0000-4000-8000-000000000802', 'mini_observer_qa', 'omsk')
on conflict (id) do nothing;

insert into madzone.telegram_connections (player_id, chat_id)
values ('d1150000-0000-4000-8000-000000000801', 852000001), ('d1150000-0000-4000-8000-000000000802', 852000002)
on conflict (player_id) do update set chat_id = excluded.chat_id;

insert into madzone.teams (id, name)
values ('d1150000-0000-4000-8000-000000000803', 'Радиосвязь') on conflict (id) do nothing;

insert into madzone.games (id, city_slug, title, starts_at, registration_closes_at, published)
values ('d1150000-0000-4000-8000-000000000804', 'omsk', 'Сигнал в тоннеле', now() - interval '1 minute', now() - interval '2 minutes', true),
  ('d1150000-0000-4000-8000-000000000805', 'omsk', 'Следующий выход', now() + interval '1 day', now() + interval '1 day', true)
on conflict (id) do update set starts_at = excluded.starts_at, registration_closes_at = excluded.registration_closes_at;

insert into madzone.game_routes (game_id, duration_minutes)
values ('d1150000-0000-4000-8000-000000000804', 120), ('d1150000-0000-4000-8000-000000000805', 120)
on conflict (game_id) do nothing;

insert into madzone.game_stages (game_id, position, title, task)
values ('d1150000-0000-4000-8000-000000000804', 1, 'Найди код сигнала', 'Проверь первый сектор.'),
  ('d1150000-0000-4000-8000-000000000805', 1, 'Закрыто до старта', 'Подожди старта.')
on conflict (game_id, position) do nothing;

insert into madzone.game_codes (game_id, stage_position, code)
values ('d1150000-0000-4000-8000-000000000804', 1, 'TG001'),
  ('d1150000-0000-4000-8000-000000000804', 1, 'TG002'),
  ('d1150000-0000-4000-8000-000000000804', 1, 'TG003'),
  ('d1150000-0000-4000-8000-000000000805', 1, 'NEXT1')
on conflict (game_id, code) do nothing;

insert into madzone.game_entries (game_id, team_id, locked_at)
values ('d1150000-0000-4000-8000-000000000804', 'd1150000-0000-4000-8000-000000000803', now()),
  ('d1150000-0000-4000-8000-000000000805', 'd1150000-0000-4000-8000-000000000803', now())
on conflict (game_id, team_id) do nothing;

insert into madzone.game_starters (game_id, team_id, player_id, is_guest)
values ('d1150000-0000-4000-8000-000000000804', 'd1150000-0000-4000-8000-000000000803', 'd1150000-0000-4000-8000-000000000801', false),
  ('d1150000-0000-4000-8000-000000000805', 'd1150000-0000-4000-8000-000000000803', 'd1150000-0000-4000-8000-000000000801', false)
on conflict do nothing;

delete from madzone.room_finds where game_id = 'd1150000-0000-4000-8000-000000000804';
delete from madzone.room_progress where game_id = 'd1150000-0000-4000-8000-000000000804';
