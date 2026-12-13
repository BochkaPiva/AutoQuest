-- Run after notification-fixture.sql. All test writes roll back, no provider calls.
begin;

insert into auth.sessions(id,user_id,factor_id,aal) values
  ('e1200000-0000-4000-8000-000000000021','e1200000-0000-4000-8000-000000000001','e1200000-0000-4000-8000-000000000011','aal2'),
  ('e1200000-0000-4000-8000-000000000022','e1200000-0000-4000-8000-000000000002','e1200000-0000-4000-8000-000000000012','aal2');
insert into auth.mfa_amr_claims(id,session_id,authentication_method,created_at,updated_at) values
  ('e1200000-0000-4000-8000-000000000031','e1200000-0000-4000-8000-000000000021','totp',now(),now()),
  ('e1200000-0000-4000-8000-000000000032','e1200000-0000-4000-8000-000000000022','totp',now(),now());

insert into madzone.teams(id, name, city_slug) values
  ('e1200000-0000-4000-8000-000000000051', 'Проверка активного состава', 'notice-test'),
  ('e1200000-0000-4000-8000-000000000052', 'Проверка завершивших', 'notice-test');
insert into madzone.games(id,city_slug,title,starts_at,registration_closes_at,published) values
  ('e1200000-0000-4000-8000-000000000041','notice-test','Локальная игра уведомлений',now() - interval '1 minute',now() - interval '2 minutes',true);
insert into madzone.game_routes(game_id,duration_minutes) values ('e1200000-0000-4000-8000-000000000041',60);
insert into madzone.game_stages(game_id,position,title,task) values
  ('e1200000-0000-4000-8000-000000000041',1,'Первый шаг','Тест');
insert into madzone.game_entries(game_id,team_id,locked_at) values
  ('e1200000-0000-4000-8000-000000000041','e1200000-0000-4000-8000-000000000051',now()),
  ('e1200000-0000-4000-8000-000000000041','e1200000-0000-4000-8000-000000000052',now());
insert into madzone.game_starters(game_id,team_id,player_id,is_guest) values
  ('e1200000-0000-4000-8000-000000000041','e1200000-0000-4000-8000-000000000051','e1200000-0000-4000-8000-000000000003',false),
  ('e1200000-0000-4000-8000-000000000041','e1200000-0000-4000-8000-000000000052','e1200000-0000-4000-8000-000000000004',true);
insert into madzone.room_progress(game_id,team_id,stage_position,stage_started_at,finished_at) values
  ('e1200000-0000-4000-8000-000000000041','e1200000-0000-4000-8000-000000000052',1,now() - interval '2 minutes', now() - interval '1 minute');

do $$
declare
  authorization_owner text := '{"sub":"e1200000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2","session_id":"e1200000-0000-4000-8000-000000000021"}';
  authorization_city text := '{"sub":"e1200000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2","session_id":"e1200000-0000-4000-8000-000000000022"}';
  authorization_player text := '{"sub":"e1200000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal1"}';
  authorization_other text := '{"sub":"e1200000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal1"}';
  player uuid := 'e1200000-0000-4000-8000-000000000003';
  device uuid := 'e1200000-0000-4000-8000-000000000061';
  game uuid := 'e1200000-0000-4000-8000-000000000041';
  pending_id uuid;
  invite_id uuid;
  active_id uuid;
  finished_id uuid;
  result jsonb;
  job jsonb;
begin
  assert not has_function_privilege('anon','public.player_notice_feed()','EXECUTE');
  assert not has_function_privilege('anon','public.player_notification_inbox()','EXECUTE');
  assert not has_function_privilege('anon','public.clear_player_notifications(uuid[],uuid[])','EXECUTE');
  assert not has_function_privilege('authenticated','public.claim_command_notice_jobs(text,integer)','EXECUTE');
  assert not has_table_privilege('authenticated','madzone.notice_receipts','SELECT');
  assert madzone.notice_due('Asia/Omsk','2026-12-11 20:00Z'::timestamptz) = '2026-12-12 03:00Z'::timestamptz;

  perform set_config('request.jwt.claims', authorization_player, true);
  begin
    perform public.command_notice_workspace();
    raise exception 'ordinary player could open composer';
  exception when insufficient_privilege then assert sqlerrm = 'notice_forbidden'; end;
  assert not public.set_player_notice_preference('telegram',true);
  insert into madzone.telegram_connections(player_id,chat_id) values (player,99112013003);
  assert public.set_player_notice_preference('telegram',true);
  assert public.set_player_notice_preference('push',true,device,'https://fcm.googleapis.com/fcm/send/local-notice',
    'B' || repeat('A',86),repeat('B',22));
  assert (public.player_notice_preferences(device)->>'push')::boolean;

  perform set_config('request.jwt.claims', authorization_city, true);
  assert not (public.command_notice_workspace()->>'owner')::boolean;
  assert jsonb_array_length(public.command_notice_workspace()->'cities') = 1;
  begin
    perform public.preview_command_notice('platform',p_title=>'Тестовая новость',p_body=>'Тестовое сообщение');
    raise exception 'city commander reached every city';
  exception when insufficient_privilege then assert sqlerrm = 'notice_forbidden'; end;
  begin
    perform public.preview_command_notice('city','notice-other',p_title=>'Тестовая новость',p_body=>'Тестовое сообщение');
    raise exception 'city commander reached a foreign city';
  exception when insufficient_privilege then assert sqlerrm = 'notice_forbidden'; end;
  result := public.preview_command_notice('city','notice-test',p_title=>'Ночной анонс',p_body=>'Маршрут скоро откроется',p_push=>true,p_telegram=>true);
  assert result->>'result' = 'ready', result::text;
  assert result->'counts' @> '{"inbox":3,"push":1,"telegram":1}';
  pending_id := (result->>'id')::uuid;
  assert not exists (select 1 from madzone.notice_receipts n where n.notice_id = pending_id);

  perform set_config('request.jwt.claims', authorization_owner, true);
  assert public.send_command_notice(pending_id)->>'result' = 'expired';
  perform set_config('request.jwt.claims', authorization_player, true);
  assert public.set_player_notice_preference('editorial',false);
  perform set_config('request.jwt.claims', authorization_city, true);
  assert public.send_command_notice(pending_id)->>'result' = 'changed';

  perform set_config('request.jwt.claims', authorization_player, true);
  assert public.set_player_notice_preference('editorial',true);
  perform set_config('request.jwt.claims', authorization_city, true);
  result := public.preview_command_notice('city','notice-test',p_title=>'Ночной анонс',p_body=>'Маршрут скоро откроется',p_push=>true,p_telegram=>true);
  pending_id := (result->>'id')::uuid;
  update auth.mfa_amr_claims set updated_at = now() - interval '20 minutes'
    where session_id = 'e1200000-0000-4000-8000-000000000022';
  assert madzone.admin_mfa_factor(true) is not null;
  update auth.mfa_amr_claims set updated_at = now() - interval '31 minutes'
    where session_id = 'e1200000-0000-4000-8000-000000000022';
  assert public.send_command_notice(pending_id)->>'result' = 'mfa';
  update auth.mfa_amr_claims set updated_at = now() where session_id = 'e1200000-0000-4000-8000-000000000022';
  result := public.send_command_notice(pending_id);
  assert result->>'result' = 'sent', result::text;
  assert public.send_command_notice(pending_id)->>'result' = 'sent';
  assert (select count(*) from madzone.notice_receipts where notice_id = pending_id) = 3;
  assert (select count(*) from madzone.notice_delivery_jobs where notice_id = pending_id) = 2;
  update madzone.notice_delivery_jobs set due_at = now() where notice_id = pending_id;

  -- Provider boundary. Claim, inspect, authorize, and acknowledge with a local successful adapter result.
  select value into job from jsonb_array_elements(public.claim_command_notice_jobs('push')) where value->>'title' = 'Ночной анонс';
  assert job is not null and public.can_send_command_notice_job((job->>'id')::uuid,(job->>'lease')::uuid);
  perform public.finish_command_notice_job((job->>'id')::uuid,(job->>'lease')::uuid,'sent');
  select value into job from jsonb_array_elements(public.claim_command_notice_jobs('telegram')) where value->>'title' = 'Ночной анонс';
  assert job is not null and public.can_send_command_notice_job((job->>'id')::uuid,(job->>'lease')::uuid);
  perform set_config('request.jwt.claims', authorization_player, true);
  assert public.set_player_notice_preference('telegram',false);
  assert not public.can_send_command_notice_job((job->>'id')::uuid,(job->>'lease')::uuid);
  perform public.finish_command_notice_job((job->>'id')::uuid,(job->>'lease')::uuid,'cancelled');

  assert public.player_notice_feed() @> jsonb_build_array(jsonb_build_object('id',pending_id,'read',false));
  perform public.mark_player_notice_read(pending_id);
  assert public.player_notice_feed() @> jsonb_build_array(jsonb_build_object('id',pending_id,'read',true));
  assert public.set_player_notice_preference('editorial',false);
  assert not public.player_notice_feed() @> jsonb_build_array(jsonb_build_object('id',pending_id));
  perform set_config('request.jwt.claims', authorization_other, true);
  assert not public.player_notice_feed() @> jsonb_build_array(jsonb_build_object('id',pending_id));
  perform public.mark_player_notice_read(pending_id);
  assert not exists (select 1 from madzone.notice_receipts where notice_id = pending_id and player_id = (select auth.uid()));

  perform set_config('request.jwt.claims', authorization_city, true);
  result := public.preview_command_notice('game_active','notice-test',game,'Координатор','Сообщение действующим экипажам');
  assert result->'counts'->>'inbox' = '1', result::text;
  active_id := (result->>'id')::uuid;
  assert public.send_command_notice(active_id)->>'result' = 'sent';
  assert (select player_id from madzone.notice_receipts where notice_id = active_id) = player;
  result := public.preview_command_notice('game_finished','notice-test',game,'Координатор','Сообщение финишировавшим');
  assert result->'counts'->>'inbox' = '1', result::text;
  finished_id := (result->>'id')::uuid;
  assert public.send_command_notice(finished_id)->>'result' = 'sent';
  assert (select player_id from madzone.notice_receipts where notice_id = finished_id) = 'e1200000-0000-4000-8000-000000000004';
  -- The bell has a separate dismissal state from the real invitation and delivery jobs.
  insert into madzone.team_invites(team_id,invitee_id) values ('e1200000-0000-4000-8000-000000000051',player)
    returning id into invite_id;
  perform set_config('request.jwt.claims', authorization_other, true);
  perform public.clear_player_notifications(array[pending_id],array[invite_id]);
  perform set_config('request.jwt.claims', authorization_player, true);
  assert public.set_player_notice_preference('editorial',true);
  result := public.player_notification_inbox();
  assert result->'invites' @> jsonb_build_array(jsonb_build_object('id',invite_id));
  assert result->'receiptIds' @> jsonb_build_array(pending_id);
  perform public.clear_player_notifications(array[pending_id,finished_id],array[invite_id]);
  perform public.clear_player_notifications(array[pending_id,finished_id],array[invite_id]);
  result := public.player_notification_inbox();
  assert not result->'invites' @> jsonb_build_array(jsonb_build_object('id',invite_id));
  assert public.team_workspace()->'invites' @> jsonb_build_array(jsonb_build_object('id',invite_id));
  assert not public.player_notice_feed() @> jsonb_build_array(jsonb_build_object('id',pending_id));
  assert result->'receiptIds' @> jsonb_build_array(active_id);
  assert (select count(*) from madzone.notice_receipts where notice_id = pending_id and dismissed_at is not null) = 1;
  assert (select count(*) from madzone.notice_delivery_jobs where notice_id = pending_id) = 2;
  assert (select dismissed_at is null from madzone.notice_receipts where notice_id = finished_id);
  perform set_config('request.jwt.claims', authorization_city, true);
  result := public.preview_command_notice('game_roster','notice-test',game,'Расписание','Проверьте время встречи');
  assert result->'counts'->>'inbox' = '2', result::text;
  update madzone.city_admins set expires_at = now() - interval '1 hour' where city_slug = 'notice-test';
  assert public.send_command_notice((result->>'id')::uuid)->>'result' = 'forbidden';
end;
$$;

rollback;
