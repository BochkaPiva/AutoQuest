begin;

insert into auth.users(id, email) values
 ('ee990000-0000-4000-8000-000000000001','desk-owner@example.test'),
 ('ee990000-0000-4000-8000-000000000002','desk-player@example.test'),
 ('ee990000-0000-4000-8000-000000000003','desk-deputy@example.test'),
 ('ee990000-0000-4000-8000-000000000004','flow-captain@example.test'),
 ('ee990000-0000-4000-8000-000000000005','flow-player@example.test');
insert into madzone.entry_acceptances(player_id,kind,version)
select u.id,d.kind,d.version from auth.users u cross join madzone.entry_documents d
where u.email in ('desk-owner@example.test','desk-player@example.test','desk-deputy@example.test','flow-captain@example.test','flow-player@example.test')
  and d.is_current and d.kind in ('rules','consent');
insert into public.profiles(id,nickname,home_city) values
 ('ee990000-0000-4000-8000-000000000001','desk_owner','omsk'),
 ('ee990000-0000-4000-8000-000000000002','desk_player','omsk'),
 ('ee990000-0000-4000-8000-000000000003','desk_deputy','omsk'),
 ('ee990000-0000-4000-8000-000000000004','flow_captain','omsk'),
 ('ee990000-0000-4000-8000-000000000005','flow_player','omsk');
insert into madzone.telegram_connections(player_id, chat_id) values
 ('ee990000-0000-4000-8000-000000000002',99000880002),
 ('ee990000-0000-4000-8000-000000000003',99000880003);
insert into madzone.cities(slug,name,time_zone) values
 ('desk-test','Тестовый город','Asia/Omsk'), ('desk-other','Другой город','Asia/Omsk');
insert into madzone.teams(id, name, city_slug, captain_id) values
 ('ee990000-0000-4000-8000-000000000055','Экипаж проверки','desk-test','ee990000-0000-4000-8000-000000000004');
insert into madzone.team_members(team_id,user_id) values
 ('ee990000-0000-4000-8000-000000000055','ee990000-0000-4000-8000-000000000004'),
 ('ee990000-0000-4000-8000-000000000055','ee990000-0000-4000-8000-000000000005');
insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at)
values ('ee990000-0000-4000-8000-000000000011','ee990000-0000-4000-8000-000000000001','totp','verified',now(),now()),
 ('ee990000-0000-4000-8000-000000000013','ee990000-0000-4000-8000-000000000003','totp','verified',now(),now());
insert into auth.sessions(id,user_id,factor_id,aal)
values ('ee990000-0000-4000-8000-000000000021','ee990000-0000-4000-8000-000000000001','ee990000-0000-4000-8000-000000000011','aal2'),
 ('ee990000-0000-4000-8000-000000000023','ee990000-0000-4000-8000-000000000003','ee990000-0000-4000-8000-000000000013','aal2');
insert into auth.mfa_amr_claims(id,session_id,authentication_method,created_at,updated_at)
values ('ee990000-0000-4000-8000-000000000031','ee990000-0000-4000-8000-000000000021','totp',now(),now()),
 ('ee990000-0000-4000-8000-000000000033','ee990000-0000-4000-8000-000000000023','totp',now(),now());
insert into madzone.platform_admins(player_id,factor_id)
values ('ee990000-0000-4000-8000-000000000001','ee990000-0000-4000-8000-000000000011');

do $$
declare
  app uuid := 'ee990000-0000-4000-8000-000000000041';
  grant_id uuid := 'ee990000-0000-4000-8000-000000000042';
  other_draft uuid;
  player uuid := 'ee990000-0000-4000-8000-000000000002';
  deputy uuid := 'ee990000-0000-4000-8000-000000000003';
  owner_claims text := '{"sub":"ee990000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2","session_id":"ee990000-0000-4000-8000-000000000021"}';
  player_claims text := '{"sub":"ee990000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
  deputy_claims text := '{"sub":"ee990000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal1"}';
  city_claims text := '{"sub":"ee990000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal2","session_id":"ee990000-0000-4000-8000-000000000023"}';
  city_factor uuid := 'ee990000-0000-4000-8000-000000000013';
  medium uuid := gen_random_uuid();
  intro_medium uuid := gen_random_uuid();
  reusable_task_medium uuid := gen_random_uuid();
  first_hint uuid := gen_random_uuid();
  delayed_hint uuid := gen_random_uuid();
  search_hint uuid := gen_random_uuid();
  hint_medium uuid := gen_random_uuid();
  flow_captain uuid := 'ee990000-0000-4000-8000-000000000004';
  flow_lead uuid := 'ee990000-0000-4000-8000-000000000005';
  flow_team uuid := 'ee990000-0000-4000-8000-000000000055';
  skip_request uuid := gen_random_uuid();
  card_request uuid := gen_random_uuid();
  close_request uuid := gen_random_uuid();
  surrender_request uuid := gen_random_uuid();
  output jsonb;
  draft uuid;
  game uuid;
  crew uuid;
  join_request uuid;
  assigned_at timestamptz;
  revoke_request uuid := gen_random_uuid();
  v integer;
  payload jsonb;
begin
  assert not has_function_privilege('anon','public.platform_directory(text,text,text,integer)','EXECUTE');
  perform set_config('request.jwt.claims',player_claims,true);
  begin
    perform public.platform_directory('overview');
    raise exception 'directory exposed';
  exception when insufficient_privilege then assert sqlerrm = 'platform_forbidden'; end;
  begin
    perform public.command_catalog('players');
    raise exception 'command catalog exposed';
  exception when insufficient_privilege then assert sqlerrm = 'platform_forbidden'; end;
  begin
    perform public.command_journal();
    raise exception 'command journal exposed';
  exception when insufficient_privilege then assert sqlerrm = 'platform_forbidden'; end;
  assert public.submit_team_creation(app,'Тестовый экипаж','Тестовый девиз') = app;
  assert public.submit_team_creation(app,'Тестовый экипаж','Тестовый девиз') = app;
  assert public.my_team_creation()->>'status' = 'pending';
  begin
    perform public.create_team('Обход модерации');
    raise exception 'team creation bypassed review';
  exception when insufficient_privilege then assert sqlerrm = 'moderation_required'; end;

  perform set_config('request.jwt.claims',owner_claims,true);
  begin
    assert public.game_builder_workspace()->'cities' @> '[{"slug":"desk-other","remaining":null}]';
    assert public.game_builder_create('desk-other') is not null;
    assert public.command_change_role('owner','desk_deputy',gen_random_uuid(),null,now() + interval '1 day') = 'ok';
    perform set_config('request.jwt.claims',city_claims,true);
    assert (public.city_admin_workspace()->>'owner')::boolean;
    update madzone.platform_admins set expires_at = now() - interval '1 second' where player_id = deputy;
    assert not (public.city_admin_workspace()->>'owner')::boolean;
    begin
      perform public.command_catalog('players');
      raise exception 'expired platform role could read the command desk';
    exception when insufficient_privilege then assert sqlerrm = 'platform_forbidden'; end;
    perform set_config('request.jwt.claims',owner_claims,true);
    assert public.command_change_role('organizer','desk_player',gen_random_uuid(),'desk-other',now() + interval '1 day',0) = 'ok';
    assert public.command_change_role('commander','desk_deputy',gen_random_uuid(),'desk-other',now() + interval '1 day') = 'ok';
    perform set_config('request.jwt.claims',city_claims,true);
    assert public.change_city_access('accept',invite => (select i.id from madzone.city_admin_invites i where i.city_slug = 'desk-other' and i.state = 'pending')) = 'ok';
    assert public.game_builder_workspace()->'cities' @> '[{"slug":"desk-other","remaining":null}]';
    assert public.command_change_role('organizer','desk_player',gen_random_uuid(),'desk-test',now() + interval '1 hour',0) = 'forbidden';
    assert public.command_change_role('organizer','desk_player',gen_random_uuid(),'desk-other',now() + interval '1 hour',0) = 'ok';
    update madzone.city_admins set expires_at = now() - interval '1 second' where city_slug = 'desk-other';
    assert public.city_admin_workspace()->'cities' = '[]'::jsonb;
    assert public.game_builder_workspace()->'cities' = '[]'::jsonb;
    perform set_config('request.jwt.claims',player_claims,true);
    assert public.game_builder_workspace()->'cities' @> '[{"slug":"desk-other","remaining":0}]';
    begin
      perform public.game_builder_create('desk-other');
      raise exception 'zero allowance could create';
    exception when raise_exception then assert sqlerrm = 'builder_allowance_used'; end;
    update madzone.game_author_cities set expires_at = now() - interval '1 second' where city_slug = 'desk-other' and player_id = player;
    assert public.game_builder_workspace()->'cities' = '[]'::jsonb;
    raise sqlstate 'MZ004';
  exception when sqlstate 'MZ004' then null;
  end;
  perform set_config('request.jwt.claims',owner_claims,true);
  begin
    -- Keep this case independent of other administrators seeded by the test suite.
    update madzone.platform_admins set expires_at = statement_timestamp()
    where player_id <> auth.uid();
    assert public.command_change_role('owner','desk_deputy',gen_random_uuid(),null,now() + interval '1 day') = 'ok';
    update madzone.platform_admins set expires_at = statement_timestamp() where player_id = deputy;
    assert public.player_account_deletion_status() = 'last_admin',
      'An expired administrator with a verified factor must not count as a successor';
    begin
      delete from auth.users where id = (select auth.uid());
      raise exception 'account deletion guard allowed removal of the last administrator';
    exception when raise_exception then assert sqlerrm = 'account_deletion_last_admin'; end;

    update madzone.platform_admins set expires_at = statement_timestamp() + interval '1 day'
    where player_id = deputy;
    assert public.player_account_deletion_status() = 'last_admin',
      'A temporary administrator cannot take over management of platform roles';
    update madzone.platform_admins set expires_at = null where player_id = deputy;
    update auth.mfa_factors set status = 'unverified' where id = city_factor;
    assert public.player_account_deletion_status() = 'last_admin';
    update auth.mfa_factors set status = 'verified' where id = city_factor;
    assert public.player_account_deletion_status() = 'ready';

    update madzone.platform_admins set expires_at = statement_timestamp()
    where player_id in (deputy, (select auth.uid()));
    assert public.player_account_deletion_status() = 'ready',
      'A former administrator should be able to delete their account';
    raise sqlstate 'MZ005';
  exception when sqlstate 'MZ005' then null;
  end;
  perform set_config('request.jwt.claims',owner_claims,true);
  assert public.platform_directory('overview')->>'requests' is not null;
  assert public.command_catalog('players', 'omsk', 'desk_player')->>'total' = '1';
  assert public.command_catalog('requests', 'omsk', 'desk_player', 'pending')->>'total' = '1';
  assert public.command_item('players', player)->'authors' = '[]'::jsonb;
  assert jsonb_array_length(public.platform_directory('requests','omsk','desk_player')) = 1;
  assert public.moderate_team_creation(app,true) = 'approved';
  assert public.moderate_team_creation(app,true) = 'approved';
  select id into crew from madzone.teams where captain_id = player;
  assert public.command_catalog('requests', 'omsk', 'desk_player', 'reviewed')->>'total' = '1';
  assert public.command_item('requests',app)->'decision'->>'actor' = 'desk_owner';
  assert public.command_catalog('teams', 'omsk', 'desk_player')->'rows'->0->>'id' = crew::text;
  assert public.command_item('teams',crew)->'roster'->0->>'role' = 'Капитан';
  assert (select count(*) from madzone.team_members m where m.team_id = crew) = 1;
  assert public.change_city_access('appoint_self','desk-test') = 'ok';
  assert public.change_city_access('appoint_self','desk-test') = 'ok';
  assert public.change_city_access('grant_author','desk-test','desk_player',null,grant_id) = 'ok';
  assert public.change_city_access('grant_author','desk-test','desk_player',null,grant_id) = 'ok';
  assert public.command_city_summary('desk-test')->'authors'->0->>'remaining' = '1';
  assert public.command_catalog('history', 'desk-test', kind => 'access')->'rows'->0->>'status' is not null;
  assert public.command_journal('desk-test', 'допуск организатора', 'access')->>'total' = '1';

  perform set_config('request.jwt.claims',player_claims,true);
  assert public.team_profile()->>'motto' = 'Тестовый девиз';
  assert public.team_profile() @> '{"cover":"night","title":null,"finishes":0}';
  assert public.manage_team(card_request,crew,'edit_card',motto => '{"cover":"route","motto":"Тестовый девиз"}') = 'ok';
  assert public.manage_team(card_request,crew,'edit_card',motto => '{"cover":"factory"}') = 'ok';
  assert public.team_profile() @> '{"cover":"route","motto":"Тестовый девиз"}';
  begin
    perform public.manage_team(gen_random_uuid(),crew,'edit_card',motto => '{"cover":"https://example.test/cover"}');
    raise exception 'arbitrary team cover accepted';
  exception when raise_exception then assert sqlerrm = 'invalid_cover'; end;
  begin
    perform public.manage_team(gen_random_uuid(),crew,'edit_card',motto => '{"cover":"factory","title":"signal"}');
    raise exception 'unearned team title accepted';
  exception when raise_exception then assert sqlerrm = 'invalid_title'; end;
  assert public.team_profile() @> '{"cover":"route","title":null,"motto":"Тестовый девиз"}';
  perform set_config('request.jwt.claims',deputy_claims,true);
  assert public.team_join_workspace('Тестовый')->'teams'->0->>'id' = crew::text;
  assert public.apply_to_team(crew) = 'ok';
  assert public.apply_to_team(crew) = 'ok';
  perform set_config('request.jwt.claims',player_claims,true);
  assert jsonb_array_length(public.team_join_workspace()->'incoming') = 1;
  join_request := (public.team_join_workspace()->'incoming'->0->>'id')::uuid;
  assert public.answer_team_join(join_request,true) = 'ok';
  assert public.answer_team_join(join_request,true) = 'ok';
  perform set_config('request.jwt.claims',deputy_claims,true);
  begin
    perform public.manage_team(gen_random_uuid(),crew,'edit_card',motto => '{"cover":"factory"}');
    raise exception 'ordinary member edited team card';
  exception when raise_exception then assert sqlerrm = 'not_captain'; end;
  perform set_config('request.jwt.claims',player_claims,true);
  assert public.manage_team(gen_random_uuid(),crew,'promote',deputy) = 'ok';
  perform set_config('request.jwt.claims',deputy_claims,true);
  assert public.manage_team(gen_random_uuid(),crew,'edit_card',motto => '{"cover":"factory","motto":"Тестовый девиз"}') = 'ok';
  assert public.team_profile()->>'cover' = 'factory';
  assert madzone.captain_game_team() = crew;
  perform set_config('request.jwt.claims',player_claims,true);
  assert public.manage_team(gen_random_uuid(),crew,'transfer',deputy) = 'ok';
  begin
    perform public.manage_team(gen_random_uuid(),crew,'promote',deputy);
    raise exception 'former captain allowed';
  exception when raise_exception then assert sqlerrm = 'not_captain'; end;
  draft := public.game_builder_create('desk-test');
  other_draft := public.game_builder_create('desk-test');
  assert public.game_builder_workspace()->'cities'->0->>'remaining' = '1';
  perform public.game_media_reserve(draft,intro_medium,draft,'intro','image/png',50);
  perform public.game_media_reserve(draft,hint_medium,search_hint,'hint','image/png',52);
  update madzone.game_media set ready = true where id = intro_medium;
  update madzone.game_media set ready = true where id = hint_medium;
  payload := (public.game_builder_workspace(draft) -> 'draft' -> 'payload') || jsonb_build_object(
    'title','Модерация маршрута','meetingPoint','Точка сбора','durationMinutes',120,
    'intro','Начните с первой загадки',
    'territory','Центр Омска','equipment',E'Фонарь\nЗапас батареек','lateBonuses',true,
    'introMedia',jsonb_build_object('id',intro_medium,'mime','image/png','bytes',50),
    'startsAt',to_char((now() + interval '2 days') at time zone 'Asia/Omsk','YYYY-MM-DD"T"HH24:MI'),
    'registrationClosesAt',to_char((now() + interval '1 day') at time zone 'Asia/Omsk','YYYY-MM-DD"T"HH24:MI'),
    'stages',jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'title','Этап','task','Задание',
      'pointLabel','Вокзал','latitude',54.99,'longitude',73.37,'gisUrl','https://2gis.ru/omsk',
      'riddle','Куда ехать?', 'answers',jsonb_build_array('Вокзал',' ЖД  вокзал '),
      'reviewSolution','Приватное доказательство решения',
      'hints',jsonb_build_array(jsonb_build_object('id',first_hint,'phase','riddle','delaySeconds',0,'text','Первый намёк'),
        jsonb_build_object('id',delayed_hint,'phase','riddle','delaySeconds',60,'text','Закрытая разгадка'),
        jsonb_build_object('id',search_hint,'phase','search','delaySeconds',0,'text','Ищи у указателя',
          'media',jsonb_build_object('id',hint_medium,'mime','image/png','bytes',52))),
      'completion',jsonb_build_object('threshold',2,'skipLimit',1,'skipPenaltyMinutes',3,'surrenderAfterMinutes',1),
      'codes',jsonb_build_array(jsonb_build_object('value','001','difficulty','A'),
        jsonb_build_object('value','0041234','difficulty','G'),jsonb_build_object('value','05012','difficulty','ABG'),
        jsonb_build_object('value','25001','difficulty','A','isBonus',true),jsonb_build_object('value','25002','difficulty','A','isBonus',true),
        jsonb_build_object('value','25004','difficulty','A','isBonus',true),jsonb_build_object('value','25005','difficulty','A','isBonus',true))),
      jsonb_build_object('id',gen_random_uuid(),'title','Финиш','task','Найди последний код',
        'pointLabel','Последняя точка','yandexUrl','https://yandex.ru/maps/',
        'riddle','Загадка финала','answers',jsonb_build_array('Финиш'),
        'completion',jsonb_build_object('threshold',17,'skipLimit',3,'skipPenaltyMinutes',3,'surrenderAfterMinutes',60),
        'codes',(select jsonb_agg(jsonb_build_object('value',lpad(n::text,5,'0'),'difficulty','N') order by n)
          from generate_series(1,20) n) || jsonb_build_array(jsonb_build_object('value','25003','difficulty','A','isBonus',true))))
  );
  perform public.game_media_reserve(draft,reusable_task_medium,(payload->'stages'->0->>'id')::uuid,'task','image/png',50);
  update madzone.game_media set ready = true where id = reusable_task_medium;
  payload := jsonb_set(jsonb_set(payload,'{stages,0,media}',jsonb_build_object('task',jsonb_build_object(
    'id',reusable_task_medium,'mime','image/png','bytes',50))),'{stages,1,media}',jsonb_build_object('task',jsonb_build_object(
    'id',reusable_task_medium,'mime','image/png','bytes',50)));
  assert public.game_builder_check(draft,1,payload);
  begin
    perform public.game_builder_save(draft,1,payload || '{"cover":"/images/game-covers/other.jpg"}'::jsonb);
    raise exception 'arbitrary cover accepted';
  exception when raise_exception then assert sqlerrm = 'builder_invalid_payload'; end;
  payload := payload || '{"cover":"night-city"}'::jsonb;
  v := public.game_builder_save(draft,1,payload);
  assert v = 2;
  assert public.game_builder_save(draft,1,payload) = v;
  assert public.game_builder_save(draft,v,payload) = v;
  begin
    perform public.game_builder_save(draft,1,payload || '{"title":"Другой черновик"}'::jsonb);
    raise exception 'stale edit overwrote the draft';
  exception when raise_exception then assert sqlerrm = 'builder_conflict'; end;
  assert (public.game_builder_workspace(draft)->'draft'->>'version')::integer = v;
  assert public.game_builder_workspace(draft)->'draft'->'payload' = payload;
  begin
    perform public.game_builder_check(draft,v,jsonb_set(payload,'{stages,0,gisUrl}',to_jsonb('https://2gis.ru.example.test/'::text)));
    raise exception 'invalid provider link accepted';
  exception when raise_exception then assert sqlerrm = 'builder_invalid_point'; end;
  begin
    perform public.game_builder_check(draft,v,jsonb_set(payload,'{stages,0,answers}',jsonb_build_array('Вокзал','ВОКЗАЛ')));
    raise exception 'case-only duplicate accepted';
  exception when raise_exception then assert sqlerrm = 'builder_invalid_riddle'; end;
  begin
    perform public.game_builder_check(draft,v,jsonb_set(payload,'{stages,0,completion,threshold}','4'));
    raise exception 'unreachable threshold accepted';
  exception when raise_exception then assert sqlerrm = 'builder_invalid_completion'; end;
  begin
    perform public.game_builder_check(draft,v,jsonb_set(payload,'{stages,0,completion,threshold}','3'));
    raise exception 'a skip was accepted at the full threshold';
  exception when raise_exception then assert sqlerrm = 'builder_invalid_completion'; end;
  begin
    perform public.game_builder_check(draft,v,jsonb_set(payload,'{stages,1,latitude}','55.01'));
    raise exception 'a partial coordinate pair was accepted';
  exception when raise_exception then assert sqlerrm = 'builder_invalid_point'; end;
  begin
    perform public.game_builder_check(draft,v,jsonb_set(payload,'{stages,0,hints,1,delaySeconds}','90000'));
    raise exception 'unreachable hint accepted';
  exception when raise_exception then assert sqlerrm = 'builder_invalid_hints'; end;
  assert public.game_builder_check(draft,v,null);
  assert (public.game_builder_workspace(draft)->'draft'->>'status') = 'draft';
  game := public.game_builder_publish(draft,v);
  assert public.game_builder_publish(draft,v) = game;
  assert public.game_builder_workspace()->'cities'->0->>'remaining' = '1';
  assert public.game_builder_workspace()->'cities'->0->>'reserved' = '1';
  begin
    perform public.game_builder_create('desk-test');
    raise exception 'draft accepted while the last allowance was reserved';
  exception when raise_exception then assert sqlerrm = 'builder_allowance_used'; end;
  begin
    update madzone.game_drafts set review_state = 'pending' where id = other_draft;
    raise exception 'last allowance reserved for two drafts';
  exception when raise_exception then assert sqlerrm = 'builder_allowance_used'; end;
  assert not (select published from madzone.games g where g.id = game);
  assert (select cover_path from madzone.games g where g.id = game) = '/images/game-covers/night-city.webp';
  assert public.game_catalog(null,null,game) = '[]'::jsonb;
  assert public.game_builder_workspace(draft)->'draft'->>'status' = 'pending';
  assert (select intro from madzone.game_routes g where g.game_id = game) = 'Начните с первой загадки';
  assert (select exact_answers from madzone.game_stage_points g where g.game_id = game and g.stage_position = 1) = array['Вокзал',' ЖД  вокзал '];
  assert (select map_links from madzone.game_stage_points g where g.game_id = game and g.stage_position = 1) = '{"gis":"https://2gis.ru/omsk","yandex":null}'::jsonb;
  assert (select s.medium from madzone.stage_media s where s.game_id = game and s.position = 1 and s.slot = 'intro') = intro_medium;
  assert (select count(*) from madzone.stage_media s where s.game_id = game and s.slot = 'task' and s.medium = reusable_task_medium) = 2;
  assert public.game_media_room(game,1,'intro') is null;
  assert public.game_announcement_details(game) is null;
  assert public.game_sequenced_hint_media(game,1,search_hint,hint_medium) is null;
  assert (select array_agg(c.difficulty order by c.code) from madzone.game_codes c
    where c.game_id = game and not c.is_bonus) = array_fill('N'::text, array[20]) || array['A','G','ABG'];

  perform set_config('request.jwt.claims',owner_claims,true);
  assert public.game_review_queue('desk-test',null)->0->>'id' = draft::text;
  assert public.command_catalog('game_review','desk-test','desk_player','pending')->'rows'->0->>'id' = draft::text;
  assert public.command_catalog('games','desk-test',state => 'pending')->'rows'->0->>'id' = draft::text;
  assert public.command_journal('desk-test','Маршрут отправлен на проверку','game')->>'total' = '1';
  assert public.command_journal('desk-test','Маршрут отправлен на проверку','game')->'rows'->0->>'reviewVersion' = (v + 1)::text;
  assert public.command_launches('desk-test') = '[]'::jsonb;
  assert public.game_builder_workspace(draft)->'draft'->>'reviewer' = 'true';
  v := v + 1;
  assert public.game_draft_review_preview(draft)->>'canDecide' = 'true';
  assert public.game_draft_review_preview(draft)->'payload'->>'cover' = 'night-city';
  assert exists (select 1 from jsonb_array_elements(public.player_notice_feed()) n
    where n->>'id' = draft::text and n->>'scope' = 'game_review' and n->>'read' = 'false');
  perform public.mark_player_notice_read(draft);
  assert exists (select 1 from jsonb_array_elements(public.player_notice_feed()) n
    where n->>'id' = draft::text and n->>'read' = 'true');
  perform set_config('request.jwt.claims',player_claims,true);
  assert public.game_draft_review_preview(draft) is null;
  assert not exists (select 1 from jsonb_array_elements(public.player_notice_feed()) n where n->>'id' = draft::text);
  begin
    perform public.review_game_draft(draft,v,true);
    raise exception 'unassigned author could publish';
  exception when insufficient_privilege then assert sqlerrm = 'city_review_forbidden'; end;
  perform set_config('request.jwt.claims',owner_claims,true);
  begin
    update madzone.game_drafts set author_id = (select auth.uid()), quota_state = null where id = draft;
    assert public.city_game_review('desk-test',draft)->'item'->>'status' = 'pending';
    assert public.game_draft_review_preview(draft)->>'canDecide' = 'true';
    assert public.review_game_draft(draft,v,true) = 'ok';
    assert (select published from madzone.games g where g.id = game);
    assert public.game_draft_review_preview(draft) is null;
    assert not exists (select 1 from jsonb_array_elements(public.player_notice_feed()) n where n->>'id' = draft::text);
    raise sqlstate 'MZ004';
  exception when sqlstate 'MZ004' then null;
  end;

  insert into madzone.game_media(id,draft_id,stage_id,slot,mime,bytes,ready)
  values (medium,draft,(payload->'stages'->0->>'id')::uuid,'task','image/png',50,true);
  insert into madzone.city_admins(city_slug,player_id,factor_id) values ('desk-other',deputy,city_factor);
  perform set_config('request.jwt.claims',city_claims,true);
  assert public.city_game_review('desk-other',draft)->'item' = 'null'::jsonb;
  assert public.game_draft_review_preview(draft) is null;
  assert public.game_builder_workspace(draft)->'draft' = 'null'::jsonb;
  assert public.game_media_author(draft,medium) is null;
  assert public.game_media_author(draft,intro_medium) is null;
  begin
    perform public.city_game_review('desk-test',draft);
    raise exception 'foreign city review queue exposed';
  exception when insufficient_privilege then assert sqlerrm = 'city_review_forbidden'; end;
  begin
    perform public.review_game_draft(draft,v,true);
    raise exception 'other city could publish';
  exception when insufficient_privilege then assert sqlerrm = 'city_review_forbidden'; end;

  update madzone.city_admins set player_id = deputy, factor_id = city_factor where city_slug = 'desk-test';
  assert public.city_game_review('desk-test',draft)->'rows'->0->>'id' = draft::text;
  assert public.city_game_review('desk-test',draft)->'item'->>'reviewVersion' = v::text;
  assert public.game_builder_workspace(draft)->'draft'->>'canDecide' = 'true';
  assert public.game_builder_workspace(draft)->'draft'->'payload'->'stages'->0->>'reviewSolution' = 'Приватное доказательство решения';
  assert public.game_media_author(draft,medium)->>'id' = medium::text;
  assert public.game_media_author(draft,medium,true) is null;
  update auth.mfa_amr_claims set updated_at = now() - interval '31 minutes' where id = 'ee990000-0000-4000-8000-000000000033';
  begin
    perform public.review_game_draft(draft,v,true);
    raise exception 'city reviewer could publish without fresh TOTP';
  exception when insufficient_privilege then assert sqlerrm = 'fresh_mfa_required'; end;
  update auth.mfa_amr_claims set updated_at = now() where id = 'ee990000-0000-4000-8000-000000000033';
  begin
    assert public.reject_game_draft(draft,v,'Маршрут невозможно согласовать') = 'ok';
    assert public.reject_game_draft(draft,v,'Маршрут невозможно согласовать') = 'ok';
    assert public.city_game_review('desk-test',draft,true)->'item'->>'status' = 'rejected';
    assert public.city_game_review('desk-test',draft,true)->'history'->0->>'action' = 'game_rejected';
    assert not exists (select 1 from madzone.games g where g.id = game);
    perform set_config('request.jwt.claims',player_claims,true);
    assert public.game_builder_workspace(draft)->'draft'->>'status' = 'rejected';
    assert public.game_builder_workspace(draft)->'draft'->>'reviewNote' = 'Маршрут невозможно согласовать';
    assert public.game_builder_workspace()->'cities'->0->>'remaining' = '1';
    assert public.game_builder_workspace()->'cities'->0->>'reserved' = '0';
    begin
      perform public.game_builder_publish(draft,v + 1);
      raise exception 'rejected draft was resubmitted';
    exception when raise_exception then assert sqlerrm = 'builder_locked'; end;
    raise sqlstate 'MZ003' using message = 'rejection_checked';
  exception when sqlstate 'MZ003' then null;
  end;
  perform set_config('request.jwt.claims',owner_claims,true);
  assert public.game_builder_workspace(draft)->'draft'->>'canDecide' = 'false';
  assert public.game_draft_review_preview(draft)->>'canDecide' = 'false';
  begin
    perform public.review_game_draft(draft,v,true);
    raise exception 'platform observer could publish';
  exception when insufficient_privilege then assert sqlerrm = 'city_review_forbidden'; end;

  perform set_config('request.jwt.claims',city_claims,true);
  assert public.review_game_draft(draft,v,false,'Уточни формулировку') = 'ok';
  assert public.city_game_review('desk-test',draft,true)->'history'->0->>'reason' = 'Уточни формулировку';
  assert public.game_media_author(draft,medium) is null;
  perform set_config('request.jwt.claims',owner_claims,true);
  assert public.command_item('game_review',draft)->'history'->0->>'reason' = 'Уточни формулировку';
  assert not exists (select 1 from madzone.games g where g.id = game);
  perform set_config('request.jwt.claims',player_claims,true);
  assert public.game_builder_workspace(draft)->'draft'->>'reviewNote' = 'Уточни формулировку';
  v := (public.game_builder_workspace(draft)->'draft'->>'version')::integer;
  payload := payload || '{"cover":"night-line"}'::jsonb;
  v := public.game_builder_save(draft,v,payload);
  game := public.game_builder_publish(draft,v);
  perform set_config('request.jwt.claims',owner_claims,true);
  assert exists (select 1 from jsonb_array_elements(public.player_notice_feed()) n
    where n->>'id' = draft::text and n->>'read' = 'false');
  perform set_config('request.jwt.claims',city_claims,true);
  begin
    perform public.review_game_draft(draft,v - 1,true);
    raise exception 'old review accepted a new draft';
  exception when raise_exception then assert sqlerrm = 'builder_conflict'; end;
  v := v + 1;
  assert public.review_game_draft(draft,v,true) = 'ok';
  assert public.review_game_draft(draft,v,true) = 'ok';
  assert (select remaining_games from madzone.game_author_cities a where a.city_slug = 'desk-test' and a.player_id = player) = 0;
  assert (select quota_state from madzone.game_drafts d where d.id = draft) = 'charged';
  update madzone.city_admins set player_id = 'ee990000-0000-4000-8000-000000000001',
    factor_id = 'ee990000-0000-4000-8000-000000000011' where city_slug = 'desk-test';
  perform set_config('request.jwt.claims',owner_claims,true);
  assert (select published from madzone.games g where g.id = game);
  assert public.command_journal('desk-test','Игра опубликована','game')->'rows'->0->>'reviewVersion' = v::text;
  assert public.command_launches('desk-test')->0->>'id' = game::text;
  perform set_config('request.jwt.claims',player_claims,true);
  output := public.game_catalog(null,null,game)->0;
  assert output->>'coverPath' = '/images/game-covers/night-line.jpg';
  assert not (output ?| array['payload','stages','reviewSolution','codes']);
  assert (public.game_operation_workspace(game)->>'snapshotAt')::bigint > 0;
  perform set_config('request.jwt.claims',deputy_claims,true);
  assert public.game_operation_workspace(game) is null;

  begin
  perform set_config('request.jwt.claims',jsonb_build_object('sub',flow_captain,'aal','aal1')::text,true);
  assert public.game_announcement_details(game)->>'territory' = 'Центр Омска';
  assert public.game_announcement_details(game)->>'equipment' = E'Фонарь\nЗапас батареек';
  assert public.game_roster_workspace(game)->>'hasStageCompletion' = 'true';
  begin
    perform public.submit_game_roster_with_lead(game,array[flow_captain,flow_lead],array[]::text[],player);
    raise exception 'outside player assigned';
  exception when raise_exception then assert sqlerrm = 'invalid_stage_lead'; end;
  perform public.submit_game_roster_with_lead(game,array[flow_captain,flow_lead],array[]::text[],flow_lead);
  assert public.game_roster_workspace(game)->'captainRoster'->>'stageLeadId' = flow_lead::text;
  assert public.game_room(game)->>'phase' = 'waiting';
  assert jsonb_array_length(public.game_room(game)->'waiting'->'players') = 2;
  assert public.game_room_history(game)->'stages' = '[]'::jsonb;

  -- Move through the planned start in the isolated test without sleeping.
  update madzone.games g set registration_closes_at = statement_timestamp() - interval '10 seconds',
    starts_at = statement_timestamp() - interval '5 seconds' where g.id = game;
  perform set_config('request.jwt.claims',player_claims,true);
  assert public.operate_game(game,'start',0) = 'ok';
  assert public.game_stage_respond(game,1,'complete',gen_random_uuid())->>'result' = 'forbidden';
  assert public.game_room(game) is null;
  update madzone.game_run_control c set started_at = statement_timestamp() - interval '5 seconds' where c.game_id = game;

  perform set_config('request.jwt.claims',jsonb_build_object('sub',flow_captain,'aal','aal1')::text,true);
  assert public.game_room(game)->'stage'->>'intro' = 'Начните с первой загадки';
  assert public.game_room(game)::text not like '%Приватное доказательство решения%';
  assert jsonb_array_length(public.game_room_history(game)->'stages') = 1;
  assert public.game_room_history(game)->'stages'->0->>'task' is null;
  assert public.game_room_history_media(game,1,'task',reusable_task_medium) is null;
  assert public.game_room(game)->'stage'->'hints'->0->>'text' = 'Первый намёк';
  assert jsonb_array_length(public.game_room(game)->'stage'->'hints') = 2;
  assert public.game_room(game)::text not like '%Закрытая разгадка%';
  assert not public.open_sequenced_stage_hint(game,1,delayed_hint);
  assert public.open_sequenced_stage_hint(game,1,first_hint);
  assert public.open_sequenced_stage_hint(game,1,first_hint);
  assert public.game_sequenced_hint_media(game,1,search_hint,hint_medium) is null;
  assert public.game_room(game)->>'numericCodes' = 'true';
  assert public.submit_game_room_code(game,1,'25001')->>'result' = 'riddle_required';
  assert public.game_stage_respond(game,1,'skip_code',gen_random_uuid())->>'result' = 'unavailable';
  assert public.submit_game_room_riddle(game,1,' жд  ВОКЗАЛ ')->>'result' = 'point_opened';
  assert public.game_room(game)->'stage'->'hints'->0->>'id' = search_hint::text;
  assert not public.open_sequenced_stage_hint(game,1,first_hint);
  assert public.open_sequenced_stage_hint(game,1,search_hint);
  assert public.game_sequenced_hint_media(game,1,search_hint,hint_medium)->>'id' = hint_medium::text;
  assert public.submit_game_room_code(game,1,'001')->>'result' = 'accepted';
  assert public.game_stage_respond(game,1,'complete',gen_random_uuid())->>'result' = 'threshold_required';

  perform set_config('request.jwt.claims',jsonb_build_object('sub',flow_lead,'aal','aal1')::text,true);
  assert public.game_room(game)->'stage'->'point'->'maps'->>'gis' = 'https://2gis.ru/omsk';
  assert jsonb_path_exists(public.game_room(game), '$.stage.codeClasses[*] ? (@.class == "ABG")');
  assert public.game_room_history_media(game,1,'task',reusable_task_medium)->>'id' = reusable_task_medium::text;
  assert public.game_room_history_media(game,2,'task',reusable_task_medium) is null;
  assert public.game_stage_respond(game,1,'complete',gen_random_uuid())->>'result' = 'threshold_required';
  assert public.game_stage_respond(game,1,'surrender',gen_random_uuid())->>'result' = 'timer_required';
  assert public.game_stage_respond(game,1,'skip_code',skip_request)->>'result' = 'ok';
  assert public.game_stage_respond(game,1,'skip_code',skip_request)->>'result' = 'ok';
  assert public.game_stage_respond(game,1,'complete',skip_request)->>'result' = 'request_conflict';
  assert public.game_stage_respond(game,1,'skip_code',gen_random_uuid())->>'result' = 'threshold_met';
  assert public.submit_game_room_code(game,1,'0041234')->>'result' = 'accepted';
  assert public.submit_game_room_code(game,1,'05012')->>'result' = 'accepted';
  assert public.game_room(game)->'stage'->>'position' = '1';
  assert public.game_room(game)->'stage'->'completion'->>'skipped' = '1';
  -- The second starter spent a skip. The captain can finish despite the legacy lead id.
  perform set_config('request.jwt.claims',jsonb_build_object('sub',flow_captain,'aal','aal1')::text,true);
  assert public.game_stage_respond(game,1,'complete',close_request)->>'result' = 'ok';
  assert public.game_stage_respond(game,1,'complete',close_request)->>'result' = 'ok';
  perform set_config('request.jwt.claims',jsonb_build_object('sub',flow_lead,'aal','aal1')::text,true);
  assert public.game_stage_respond(game,1,'complete',gen_random_uuid())->>'result' = 'stage_changed';
  assert public.game_room(game)->'stage'->>'position' = '2';
  assert public.game_room_history(game)->>'intro' = 'Начните с первой загадки';
  assert jsonb_array_length(public.game_room_history(game)->'stages') = 2;
  assert public.game_room_history(game)->'stages'->0->'point'->>'label' = 'Вокзал';
  assert public.game_room_history(game)->'stages'->1->>'task' is null;
  assert public.game_sequenced_hint_media(game,1,search_hint,hint_medium) is null;
  assert public.game_room(game)->>'bonusEntryStage' = '2';
  assert public.submit_game_room_code(game,2,'25003')->>'result' = 'riddle_required';
  assert public.submit_game_room_code(game,2,'25001')->>'result' = 'bonus';
  assert public.submit_game_room_code(game,1,'25002')->>'result' = 'bonus';
  assert public.submit_game_room_code(game,2,'25002')->>'result' = 'duplicate';
  assert public.submit_game_room_riddle(game,2,'Финиш')->>'result' = 'point_opened';
  assert public.game_room(game)->'stage'->'point'->>'label' = 'Последняя точка';
  assert public.game_room(game)->'stage'->'point'->'lat' = 'null'::jsonb;
  assert public.game_room_history(game)->'stages'->1->'point'->'lat' = 'null'::jsonb;
  assert public.game_room_history(game)->'stages'->1->'point'->'lng' = 'null'::jsonb;
  assert public.game_room_history(game)->'stages'->1->'point'->'maps'->>'yandex' = 'https://yandex.ru/maps/';
  assert public.game_room(game)->'stage'->'completion'->>'surrenderPenaltySeconds' = '3600';
  -- Replay two batches of finds separated by the usual quota window.
  for i in 1..10 loop
    if i in (1, 6) then
      update madzone.room_attempt_limits q set window_started_at = clock_timestamp() - interval '11 seconds'
      where q.game_id = game and q.player_id = auth.uid();
    end if;
    output := public.submit_game_room_code(game,2,lpad(i::text,5,'0'));
    assert output->>'result' = 'accepted', output->>'result';
  end loop;
  assert public.game_room(game)->'stage'->'completion'->>'surrenderPenaltySeconds' = '1482';
  assert public.game_stage_respond(game,2,'skip_code',gen_random_uuid())->>'result' = 'ok';
  assert public.game_room(game)->'stage'->'completion'->>'surrenderPenaltySeconds' = '1271';
  assert public.game_stage_respond(game,2,'surrender',gen_random_uuid())->>'result' = 'timer_required';

  -- Move the team clock on the second stage while keeping a plausible overall race time.
  update madzone.game_run_control c set started_at = statement_timestamp() - interval '62 minutes' where c.game_id = game;
  update madzone.room_progress p set stage_started_at = statement_timestamp() - interval '61 minutes'
    where p.game_id = game and p.team_id = flow_team;
  update madzone.room_riddle_solves s set effective_opened_at = statement_timestamp() - interval '61 minutes'
    where s.game_id = game and s.team_id = flow_team and s.stage_position = 2;
  assert public.game_stage_respond(game,2,'surrender',surrender_request)->>'result' = 'ok';
  assert public.game_stage_respond(game,2,'surrender',surrender_request)->>'result' = 'ok';
  assert public.game_room(game)->>'phase' = 'finished';
  assert public.game_room(game)->>'stagePenaltySeconds' = '1631';
  perform set_config('request.jwt.claims',jsonb_build_object('sub',flow_captain,'aal','aal1')::text,true);
  assert public.submit_game_room_code(game,2,'25004')->>'result' = 'bonus';
  assert public.submit_game_room_code(game,2,'25003')->>'result' = 'bonus';
  assert public.game_room(game)->>'bonuses' = '4';

  perform set_config('request.jwt.claims',player_claims,true);
  assert public.operate_game(game,'finish',1) = 'ok';
  assert public.game_operation_workspace(game)->'teams'->0->>'hints' = '2';
  assert public.game_operation_workspace(game)->'teams'->0->>'surrenderPenaltySeconds' = '1271';
  assert public.confirm_game_results(game,2) = 'ok';
  output := public.game_results_workspace(game)->'standings'->0;
  assert output->>'skippedCodes' = '2' and output->>'surrenderedStages' = '1' and output->>'stagePenaltySeconds' = '1631';
  assert output->>'surrenderPenaltySeconds' = '1271';
  assert (output->>'elapsedSeconds')::integer >= 5351;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',flow_captain,'aal','aal1')::text,true);
  assert public.submit_game_room_code(game,2,'25005')->>'result' = 'ended';
  assert public.game_room(game)->>'bonusEntryStage' is null;
  raise sqlstate 'MZ002' using message = 'manual_flow_checked';
  exception when sqlstate 'MZ002' then null;
  end;
  perform set_config('request.jwt.claims',owner_claims,true);
  assert public.change_platform_moderation(gen_random_uuid(),game,'archive_game','Проверка архива') = 'ok';
  assert not (select published from madzone.games g where g.id = game);
  assert public.change_platform_moderation(gen_random_uuid(),player,'restrict_player','Тест ограничения') = 'ok';
  perform set_config('request.jwt.claims',player_claims,true);
  begin
    perform madzone.check_player_restriction();
    raise exception 'restriction missing';
  exception when insufficient_privilege then assert sqlerrm = 'player_restricted'; end;
  perform set_config('request.jwt.claims',owner_claims,true);
  assert public.change_platform_moderation(gen_random_uuid(),player,'restore_player','Тест восстановления') = 'ok';
  update public.profiles set home_city = 'desk-test' where id = player;
  assert public.command_journal('omsk','desk_player','access')->>'total' = '2';
  select a.granted_at into assigned_at from madzone.city_admins a where a.city_slug = 'desk-test';
  assert public.change_city_access('revoke_admin','desk-test') = 'confirmation_required';
  assert public.revoke_city_commander('desk-test', player, assigned_at, 'Старая карточка', revoke_request) = 'assignment_changed';
  assert public.revoke_city_commander('desk-test', auth.uid(), assigned_at - interval '1 second', 'Старая карточка', revoke_request) = 'assignment_changed';
  assert public.revoke_city_commander('desk-test', auth.uid(), assigned_at, '  Завершена   передача  ', revoke_request) = 'ok';
  assert public.revoke_city_commander('desk-test', auth.uid(), assigned_at, 'Завершена передача', revoke_request) = 'ok';
  assert public.command_journal('desk-test','права коменданта отозваны','access')->>'total' = '1';
  assert public.command_journal('desk-test','права коменданта отозваны','access')->'rows'->0->>'reason' = 'Завершена передача';
  insert into madzone.admin_role_log (city_slug, action, reason, created_at) values
    ('desk-test','revoke_admin','Граница суток','2026-01-03 17:59:59+00'),
    ('desk-test','revoke_admin','Граница суток','2026-01-03 18:00:00+00');
  assert public.command_journal('desk-test','Граница суток','access','2026-01-03','2026-01-03')->>'total' = '1';
  assert public.command_journal('desk-test','Граница суток','access','2026-01-04','2026-01-04')->>'total' = '1';
end;
$$;
rollback;
