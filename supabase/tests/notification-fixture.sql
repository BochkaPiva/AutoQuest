-- Local-only accounts, cities and game used by the notification acceptance tests.
insert into madzone.cities(slug,name,time_zone) values
  ('notice-test','Город оповещений','Asia/Omsk'), ('notice-other','Другой город оповещений','Asia/Novosibirsk')
on conflict (slug) do nothing;

insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at,
  confirmation_token,recovery_token,email_change,email_change_token_new,raw_app_meta_data,raw_user_meta_data)
select '00000000-0000-0000-0000-000000000000', item.id::uuid, 'authenticated', 'authenticated',
  item.email, extensions.crypt('local-command-notices-only', extensions.gen_salt('bf')), now(), now(), now(),
  '', '', '', '', '{"provider":"email","providers":["email"]}', '{}'
from (values
  ('e1200000-0000-4000-8000-000000000001','notices-owner@example.test'),
  ('e1200000-0000-4000-8000-000000000002','notices-commander@example.test'),
  ('e1200000-0000-4000-8000-000000000003','notices-player@example.test'),
  ('e1200000-0000-4000-8000-000000000004','notices-other@example.test')
) item(id,email) on conflict (id) do nothing;

insert into madzone.entry_acceptances(player_id,kind,version)
select u.id,d.kind,d.version from auth.users u cross join madzone.entry_documents d
where u.email in ('notices-owner@example.test','notices-commander@example.test','notices-player@example.test','notices-other@example.test')
  and d.is_current and d.kind in ('rules','consent') on conflict do nothing;

insert into public.profiles(id,nickname,home_city) values
  ('e1200000-0000-4000-8000-000000000001','notices_owner','notice-test'),
  ('e1200000-0000-4000-8000-000000000002','notices_commander','notice-test'),
  ('e1200000-0000-4000-8000-000000000003','notices_player','notice-test'),
  ('e1200000-0000-4000-8000-000000000004','notices_other','notice-other') on conflict (id) do nothing;

insert into auth.mfa_factors(id,user_id,factor_type,status,friendly_name,secret,created_at,updated_at) values
  ('e1200000-0000-4000-8000-000000000011','e1200000-0000-4000-8000-000000000001','totp','verified','Тестовый TOTP','JBSWY3DPEHPK3PXP',now(),now()),
  ('e1200000-0000-4000-8000-000000000012','e1200000-0000-4000-8000-000000000002','totp','verified','Тестовый TOTP','JBSWY3DPEHPK3PXP',now(),now())
on conflict (id) do update set friendly_name = excluded.friendly_name;

insert into madzone.platform_admins(player_id,factor_id) values
  ('e1200000-0000-4000-8000-000000000001','e1200000-0000-4000-8000-000000000011') on conflict (player_id) do nothing;
insert into madzone.city_admins(city_slug,player_id,factor_id) values
  ('notice-test','e1200000-0000-4000-8000-000000000002','e1200000-0000-4000-8000-000000000012') on conflict (city_slug) do nothing;
