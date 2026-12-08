-- Synthetic player and chat. No Telegram requests.
begin;

insert into auth.users(id, email, encrypted_password, email_confirmed_at)
values ('d1150000-0000-4000-8000-000000000101', 'qa@accounts.madzone.invalid', 'test-only', now());

update auth.users set raw_app_meta_data = '{"madzone_signup_nickname":"shum_e2e"}'
where id = 'd1150000-0000-4000-8000-000000000101';

do $$
declare player constant uuid := 'd1150000-0000-4000-8000-000000000101';
begin
  assert not has_function_privilege('authenticated', 'public.telegram_recovery_target(text)', 'EXECUTE');
  assert not has_function_privilege('anon', 'public.password_login_target(text)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'public.reserve_telegram_start(bigint,bigint,timestamptz)', 'EXECUTE');
  assert not has_function_privilege('anon', 'public.reserve_telegram_onboarding(uuid,text[])', 'EXECUTE');
  assert exists (select 1 from public.profiles where id = player and nickname = 'shum_e2e');
  assert not public.password_signup_available('shum_e2e');
  assert public.telegram_recovery_target('shum_e2e') is null;
  assert public.reserve_telegram_city_welcome(player, array['omsk']) is null;

  insert into madzone.entry_acceptances(player_id, kind, version)
  select player, kind, version from madzone.entry_documents where is_current and kind in ('rules', 'consent');
  update public.profiles set home_city = 'omsk' where id = player;
  insert into madzone.telegram_connections(player_id, chat_id) values (player, 99000000101);

  assert public.telegram_recovery_target('shum_e2e')->>'chat' = '99000000101';
  assert public.reserve_telegram_city_welcome(player, array['novosibirsk']) is null;
  assert public.reserve_telegram_city_welcome(player, array['omsk'])->>'city' = 'omsk';
  assert public.reserve_telegram_city_welcome(player, array['omsk']) is null;
  perform public.finish_telegram_city_welcome(player, 'omsk');
  update madzone.telegram_city_welcomes set attempted_at = now() - interval '1 day' where player_id = player;
  assert public.reserve_telegram_city_welcome(player, array['omsk']) is null;

  update madzone.telegram_connections set reachable = false where player_id = player;
  assert public.telegram_recovery_target('shum_e2e') is null;
end;
$$;

do $$
declare
  player constant uuid := 'd1150000-0000-4000-8000-000000000101';
  chat constant bigint := 99000000101;
  started constant timestamptz := statement_timestamp();
  greeting jsonb;
begin
  delete from madzone.telegram_connections where player_id = player;
  delete from madzone.telegram_city_welcomes where player_id = player;
  update public.profiles set home_city = null where id = player;

  assert public.reserve_telegram_start(chat, 1, started)->>'state' = 'new';
  assert public.reserve_telegram_start(chat, 1, started)->>'state' = 'busy';
  assert public.reserve_telegram_start(chat, 2, started)->>'state' = 'busy';
  perform public.finish_telegram_start(chat, 1, true);
  assert public.reserve_telegram_start(chat, 1, started)->>'state' = 'duplicate';
  assert public.reserve_telegram_start(chat, 2, started)->>'state' = 'visitor';
  perform public.finish_telegram_start(chat, 2, false);

  insert into madzone.telegram_connections(player_id, chat_id) values (player, chat);
  assert public.reserve_telegram_start(chat, 3, started)->>'state' = 'setup';
  perform public.finish_telegram_start(chat, 3, false);
  assert public.reserve_telegram_onboarding(player, array['omsk']) is null;

  update public.profiles set home_city = 'omsk' where id = player;
  assert public.reserve_telegram_start(chat, 4, started)->>'nickname' = 'shum_e2e';
  greeting := public.reserve_telegram_onboarding(player, array[]::text[]);
  assert greeting->>'nickname' = 'shum_e2e' and (greeting->>'club')::boolean and not (greeting->>'invite')::boolean;
  assert public.reserve_telegram_onboarding(player, array['omsk']) is null;
  perform public.finish_telegram_onboarding(player, true);
  greeting := public.reserve_telegram_onboarding(player, array['omsk']);
  assert greeting->>'city' = 'omsk' and not (greeting->>'club')::boolean and (greeting->>'invite')::boolean;
  perform public.finish_telegram_onboarding(player, false, 'omsk');
  assert public.reserve_telegram_onboarding(player, array['omsk']) is null;
end;
$$;

rollback;
