-- Apply only to the local Supabase test database.
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at,
  confirmation_token, recovery_token, email_change, email_change_token_new, raw_app_meta_data, raw_user_meta_data)
select '00000000-0000-0000-0000-000000000000'::uuid, players.id::uuid, 'authenticated', 'authenticated',
  players.nickname || '@example.test', extensions.crypt('local-crew-editor-only', extensions.gen_salt('bf')), now(), now(), now(),
  '', '', '', '', '{"provider":"email","providers":["email"]}', '{}'
from (values
  ('d1150000-0000-4000-8000-000000004001', 'crew_ui_captain'),
  ('d1150000-0000-4000-8000-000000004002', 'crew_ui_deputy'),
  ('d1150000-0000-4000-8000-000000004003', 'crew_ui_member'),
  ('d1150000-0000-4000-8000-000000004004', 'crew_ui_signal'),
  ('d1150000-0000-4000-8000-000000004005', 'crew_ui_signal2'),
  ('d1150000-0000-4000-8000-000000004006', 'other_crew_ui_signal')
) as players(id, nickname)
on conflict (id) do nothing;

insert into madzone.entry_acceptances (player_id, kind, version)
select u.id, d.kind, d.version from auth.users u cross join madzone.entry_documents d
where u.id::text like 'd1150000-0000-4000-8000-00000000400_' and d.is_current and d.kind in ('rules', 'consent')
on conflict do nothing;

insert into public.profiles (id, nickname, home_city)
select id, split_part(email, '@', 1), 'omsk' from auth.users
where id::text like 'd1150000-0000-4000-8000-00000000400_'
on conflict (id) do nothing;

insert into madzone.teams (id, name, city_slug, captain_id, motto)
values ('d1150000-0000-4000-8000-000000004100', 'Контур', 'omsk', 'd1150000-0000-4000-8000-000000004001', 'Проверка связи')
on conflict (id) do update set motto = excluded.motto, picture = null, cover_key = 'night', title_key = null;

insert into madzone.team_members (user_id, team_id, is_deputy)
values
  ('d1150000-0000-4000-8000-000000004001', 'd1150000-0000-4000-8000-000000004100', false),
  ('d1150000-0000-4000-8000-000000004002', 'd1150000-0000-4000-8000-000000004100', true),
  ('d1150000-0000-4000-8000-000000004003', 'd1150000-0000-4000-8000-000000004100', false)
on conflict (user_id) do nothing;

delete from madzone.team_invites where team_id = 'd1150000-0000-4000-8000-000000004100';

insert into madzone.games (id, city_slug, title, starts_at, registration_closes_at, published, min_players, max_players)
values ('d1150000-0000-4000-8000-000000004101', 'omsk', 'Гостевой маршрут', now() + interval '2 days',
  now() + interval '1 day', true, 2, 3)
on conflict (id) do update set starts_at = excluded.starts_at, registration_closes_at = excluded.registration_closes_at;

delete from madzone.game_entries
where game_id = 'd1150000-0000-4000-8000-000000004101' and team_id = 'd1150000-0000-4000-8000-000000004100';
