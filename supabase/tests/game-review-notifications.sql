-- Local SQL acceptance after notification-fixture.sql. No provider requests.
begin;

insert into auth.sessions(id,user_id,factor_id,aal) values
  ('e1200000-0000-4000-8000-000000000022','e1200000-0000-4000-8000-000000000002','e1200000-0000-4000-8000-000000000012','aal2');
insert into auth.mfa_amr_claims(id,session_id,authentication_method,created_at,updated_at) values
  ('e1200000-0000-4000-8000-000000000032','e1200000-0000-4000-8000-000000000022','totp',now(),now());

do $$
declare
  owner_id uuid := 'e1200000-0000-4000-8000-000000000001';
  commander uuid := 'e1200000-0000-4000-8000-000000000002';
  author uuid := 'e1200000-0000-4000-8000-000000000003';
  foreign_admin uuid := 'e1200000-0000-4000-8000-000000000006';
  city_session text := '{"sub":"e1200000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2","session_id":"e1200000-0000-4000-8000-000000000022"}';
  author_session text := '{"sub":"e1200000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal1"}';
  draft uuid;
  game uuid;
  v integer;
  payload jsonb;
  first_notice uuid;
  returned uuid;
  approved uuid;
  push_job jsonb;
  telegram_job jsonb;
begin
  assert not has_function_privilege('authenticated',
    'madzone.record_review_notice(madzone.game_drafts,text,boolean)', 'EXECUTE');
  assert not has_function_privilege('anon','madzone.visible_player_notices()', 'EXECUTE');
  insert into madzone.game_author_cities(city_slug, player_id) values ('notice-test', author)
    on conflict (city_slug,player_id) do update set remaining_games = null, expires_at = null;
  insert into madzone.telegram_connections(player_id, chat_id) values
    (commander, 99112013002), (author, 99112013003), (foreign_admin, 99112013006);
  insert into madzone.notice_preferences(player_id, telegram, editorial)
    values (commander,true,false), (author,true,false), (foreign_admin,true,false)
    on conflict (player_id) do update set telegram = true, editorial = false;
  perform set_config('request.jwt.claims',city_session,true);
  assert public.set_player_notice_preference('push',true,gen_random_uuid(),'https://fcm.googleapis.com/fcm/send/review-command',
    'B' || repeat('A',86),repeat('B',22));
  perform set_config('request.jwt.claims',author_session,true);
  assert public.set_player_notice_preference('push',true,gen_random_uuid(),'https://fcm.googleapis.com/fcm/send/review-author',
    'B' || repeat('A',86),repeat('B',22));
  draft := public.game_builder_create('notice-test');
  payload := (public.game_builder_workspace(draft)->'draft'->'payload') || jsonb_build_object(
    'title','Закрытый маршрут','meetingPoint','Точка сбора',
    'startsAt',to_char((now() + interval '2 days') at time zone 'Asia/Omsk','YYYY-MM-DD"T"HH24:MI'),
    'registrationClosesAt',to_char((now() + interval '1 day') at time zone 'Asia/Omsk','YYYY-MM-DD"T"HH24:MI'),
    'stages',jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'title','Этап','task','Задание',
      'pointLabel','Вокзал','latitude',54.99,'longitude',73.37,
      'codes',jsonb_build_array(jsonb_build_object('value','AB123','difficulty','A')))));
  v := public.game_builder_save(draft,1,payload);
  assert public.game_builder_check(draft,v,null);
  assert not exists (select 1 from madzone.command_notices n where n.draft_id = draft);
  game := public.game_builder_publish(draft,v);
  assert public.game_builder_publish(draft,v) = game;
  v := v + 1;
  select n.id into strict first_notice from madzone.command_notices n where n.draft_id = draft;
  assert (select count(*) from madzone.notice_receipts r where r.notice_id = first_notice
    and r.player_id in (owner_id, commander)) = 2;
  assert not exists (select 1 from madzone.notice_receipts r where r.notice_id = first_notice
    and r.player_id in (foreign_admin, author));
  assert (select count(*) from madzone.notice_delivery_jobs j where j.notice_id = first_notice
    and j.player_id = commander) = 2;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',commander,'aal','aal1')::text,true);
  assert not public.player_notice_feed() @> jsonb_build_array(jsonb_build_object('receiptId',first_notice));
  perform set_config('request.jwt.claims',city_session,true);
  assert public.player_notice_feed() @> jsonb_build_array(jsonb_build_object('receiptId',first_notice,
    'path','/operations/admin?section=game_review&city=notice-test&item=' || draft,'event','submitted','read',false));
  perform public.mark_player_notice_read(first_notice);
  assert public.player_notice_feed() @> jsonb_build_array(jsonb_build_object('receiptId',first_notice,'read',true));
  assert not (public.command_notice_workspace()->'history') @> jsonb_build_array(jsonb_build_object('id',first_notice));
  select value into strict push_job from jsonb_array_elements(public.claim_command_notice_jobs('push'))
    where value->'subscription'->>'endpoint' = 'https://fcm.googleapis.com/fcm/send/review-command';
  select value into strict telegram_job from jsonb_array_elements(public.claim_command_notice_jobs('telegram'))
    where value->>'chat' = '99112013002';
  assert telegram_job->>'path' = '/account/notifications' and telegram_job::text not like '%Закрытый маршрут%';
  assert public.can_send_command_notice_job((push_job->>'id')::uuid,(push_job->>'lease')::uuid);
  assert public.can_send_command_notice_job((telegram_job->>'id')::uuid,(telegram_job->>'lease')::uuid);
  update madzone.city_admins set expires_at = now() - interval '1 minute' where city_slug = 'notice-test';
  assert not public.can_send_command_notice_job((push_job->>'id')::uuid,(push_job->>'lease')::uuid);
  assert not public.player_notice_feed() @> jsonb_build_array(jsonb_build_object('receiptId',first_notice));
  update madzone.city_admins set expires_at = null where city_slug = 'notice-test';
  assert public.review_game_draft(draft,v,false,'Этап 1. Уточни координаты') = 'ok';
  assert public.review_game_draft(draft,v,false,'Этап 1. Уточни координаты') = 'ok';
  assert not public.can_send_command_notice_job((telegram_job->>'id')::uuid,(telegram_job->>'lease')::uuid);
  select n.id into strict returned from madzone.command_notices n
    where n.draft_id = draft and n.review_event = 'changes_requested';
  assert not public.player_notice_feed() @> jsonb_build_array(jsonb_build_object('receiptId',returned));
  perform set_config('request.jwt.claims',author_session,true);
  assert exists (select 1 from jsonb_array_elements(public.player_notice_feed()) n
    where n->>'id' = returned::text and n->>'path' = '/operations/builder/' || draft
      and n->>'body' like '%Этап 1. Уточни координаты%');
  select value into strict telegram_job from jsonb_array_elements(public.claim_command_notice_jobs('telegram'))
    where value->>'chat' = '99112013003';
  assert telegram_job->>'title' = 'Игру вернули на доработку' and telegram_job::text not like '%Уточни координаты%';
  assert public.can_send_command_notice_job((telegram_job->>'id')::uuid,(telegram_job->>'lease')::uuid);
  assert public.set_player_notice_preference('telegram',false);
  assert not public.can_send_command_notice_job((telegram_job->>'id')::uuid,(telegram_job->>'lease')::uuid);
  select value into strict push_job from jsonb_array_elements(public.claim_command_notice_jobs('push'))
    where value->'subscription'->>'endpoint' = 'https://fcm.googleapis.com/fcm/send/review-author';
  assert public.can_send_command_notice_job((push_job->>'id')::uuid,(push_job->>'lease')::uuid);
  v := public.game_builder_save(draft,v+1,payload || '{"title":"Исправленный маршрут"}'::jsonb);
  game := public.game_builder_publish(draft,v);
  assert not public.can_send_command_notice_job((push_job->>'id')::uuid,(push_job->>'lease')::uuid);
  perform set_config('request.jwt.claims',city_session,true);
  perform public.mark_player_notice_read(first_notice);
  assert public.player_notice_feed() @> jsonb_build_array(jsonb_build_object('event','resubmitted','id',draft,'read',false));
  assert (select count(*) from madzone.notice_delivery_jobs j join madzone.command_notices n on j.notice_id = n.id
    where n.draft_id = draft and n.review_event = 'resubmitted' and j.player_id = commander) = 2;
  begin
    assert public.reject_game_draft(draft,v+1,'Причина отказа') = 'ok';
    perform set_config('request.jwt.claims',author_session,true);
    assert exists (select 1 from jsonb_array_elements(public.player_notice_feed()) n
      where n->>'event' = 'rejected' and n->>'body' like '%Причина отказа%');
    raise sqlstate 'MZ005';
  exception when sqlstate 'MZ005' then null;
  end;
  assert public.review_game_draft(draft,v+1,true) = 'ok';
  assert public.review_game_draft(draft,v+1,true) = 'ok';
  select n.id into strict approved from madzone.command_notices n where n.draft_id = draft and n.review_event = 'approved';
  assert (select count(*) from madzone.notice_delivery_jobs j where j.notice_id = approved) = 1;
  assert exists (select 1 from madzone.notice_delivery_jobs j where j.notice_id = approved and j.channel = 'push'
    and j.player_id = author);
  perform set_config('request.jwt.claims',author_session,true);
  assert public.player_notice_feed() @> jsonb_build_array(jsonb_build_object('receiptId',approved,'path','/games/' || game),
    jsonb_build_object('receiptId',returned));
end;
$$;
rollback;
