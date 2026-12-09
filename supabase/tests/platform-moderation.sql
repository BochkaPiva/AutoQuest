begin;

insert into auth.users(id, email) values
 ('ee990000-0000-4000-8000-000000000001','desk-owner@example.test'),
 ('ee990000-0000-4000-8000-000000000002','desk-player@example.test'),
 ('ee990000-0000-4000-8000-000000000003','desk-deputy@example.test');
insert into madzone.entry_acceptances(player_id,kind,version)
select u.id,d.kind,d.version from auth.users u cross join madzone.entry_documents d
where u.email in ('desk-owner@example.test','desk-player@example.test','desk-deputy@example.test')
  and d.is_current and d.kind in ('rules','consent');
insert into public.profiles(id,nickname,home_city) values
 ('ee990000-0000-4000-8000-000000000001','desk_owner','omsk'),
 ('ee990000-0000-4000-8000-000000000002','desk_player','omsk'),
 ('ee990000-0000-4000-8000-000000000003','desk_deputy','omsk');
insert into madzone.telegram_connections(player_id, chat_id) values
 ('ee990000-0000-4000-8000-000000000002',99000880002),
 ('ee990000-0000-4000-8000-000000000003',99000880003);
insert into madzone.cities(slug,name,time_zone) values ('desk-test','Тестовый город','Asia/Omsk');
insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at)
values ('ee990000-0000-4000-8000-000000000011','ee990000-0000-4000-8000-000000000001','totp','verified',now(),now());
insert into auth.sessions(id,user_id,factor_id,aal)
values ('ee990000-0000-4000-8000-000000000021','ee990000-0000-4000-8000-000000000001','ee990000-0000-4000-8000-000000000011','aal2');
insert into auth.mfa_amr_claims(id,session_id,authentication_method,created_at,updated_at)
values ('ee990000-0000-4000-8000-000000000031','ee990000-0000-4000-8000-000000000021','totp',now(),now());
insert into madzone.platform_admins(player_id,factor_id)
values ('ee990000-0000-4000-8000-000000000001','ee990000-0000-4000-8000-000000000011');

do $$
declare
  app uuid := 'ee990000-0000-4000-8000-000000000041';
  grant_id uuid := 'ee990000-0000-4000-8000-000000000042';
  player uuid := 'ee990000-0000-4000-8000-000000000002';
  deputy uuid := 'ee990000-0000-4000-8000-000000000003';
  owner_claims text := '{"sub":"ee990000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2","session_id":"ee990000-0000-4000-8000-000000000021"}';
  player_claims text := '{"sub":"ee990000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
  deputy_claims text := '{"sub":"ee990000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal1"}';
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
  perform set_config('request.jwt.claims',deputy_claims,true);
  assert public.team_join_workspace('Тестовый')->'teams'->0->>'id' = crew::text;
  assert public.apply_to_team(crew) = 'ok';
  assert public.apply_to_team(crew) = 'ok';
  perform set_config('request.jwt.claims',player_claims,true);
  assert jsonb_array_length(public.team_join_workspace()->'incoming') = 1;
  join_request := (public.team_join_workspace()->'incoming'->0->>'id')::uuid;
  assert public.answer_team_join(join_request,true) = 'ok';
  assert public.answer_team_join(join_request,true) = 'ok';
  assert public.manage_team(gen_random_uuid(),crew,'promote',deputy) = 'ok';
  perform set_config('request.jwt.claims',deputy_claims,true);
  assert madzone.captain_game_team() = crew;
  perform set_config('request.jwt.claims',player_claims,true);
  assert public.manage_team(gen_random_uuid(),crew,'transfer',deputy) = 'ok';
  begin
    perform public.manage_team(gen_random_uuid(),crew,'promote',deputy);
    raise exception 'former captain allowed';
  exception when raise_exception then assert sqlerrm = 'not_captain'; end;
  draft := public.game_builder_create('desk-test');
  begin
    perform public.game_builder_create('desk-test');
    raise exception 'second commission draft accepted';
  exception when raise_exception then assert sqlerrm = 'builder_allowance_used'; end;
  payload := (public.game_builder_workspace(draft) -> 'draft' -> 'payload') || jsonb_build_object(
    'title','Модерация маршрута','meetingPoint','Точка сбора',
    'startsAt',to_char((now() + interval '2 days') at time zone 'Asia/Omsk','YYYY-MM-DD"T"HH24:MI'),
    'registrationClosesAt',to_char((now() + interval '1 day') at time zone 'Asia/Omsk','YYYY-MM-DD"T"HH24:MI'),
    'stages',jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'title','Этап','task','Задание',
      'answers','[]'::jsonb,'codes',jsonb_build_array(jsonb_build_object('value','AB123','difficulty','A'))))
  );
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
  assert public.game_builder_check(draft,v,null);
  assert (public.game_builder_workspace(draft)->'draft'->>'status') = 'draft';
  game := public.game_builder_publish(draft,v);
  assert public.game_builder_publish(draft,v) = game;
  assert not (select published from madzone.games g where g.id = game);
  assert public.game_builder_workspace(draft)->'draft'->>'status' = 'pending';

  perform set_config('request.jwt.claims',owner_claims,true);
  assert public.game_review_queue('desk-test',null)->0->>'id' = draft::text;
  assert public.command_catalog('game_review','desk-test','desk_player','pending')->'rows'->0->>'id' = draft::text;
  assert public.command_catalog('games','desk-test',state => 'pending')->'rows'->0->>'id' = draft::text;
  assert public.command_journal('desk-test','Маршрут отправлен на проверку','game')->>'total' = '1';
  assert public.command_journal('desk-test','Маршрут отправлен на проверку','game')->'rows'->0->>'reviewVersion' = (v + 1)::text;
  assert public.command_launches('desk-test') = '[]'::jsonb;
  assert public.game_builder_workspace(draft)->'draft'->>'reviewer' = 'true';
  v := v + 1;
  assert public.review_game_draft(draft,v,false,'Уточни формулировку') = 'ok';
  assert public.command_item('game_review',draft)->'history'->0->>'reason' = 'Уточни формулировку';
  assert not exists (select 1 from madzone.games g where g.id = game);
  perform set_config('request.jwt.claims',player_claims,true);
  assert public.game_builder_workspace(draft)->'draft'->>'reviewNote' = 'Уточни формулировку';
  v := (public.game_builder_workspace(draft)->'draft'->>'version')::integer;
  game := public.game_builder_publish(draft,v);
  perform set_config('request.jwt.claims',owner_claims,true);
  begin
    perform public.review_game_draft(draft,v - 1,true);
    raise exception 'old review accepted a new draft';
  exception when raise_exception then assert sqlerrm = 'builder_conflict'; end;
  v := v + 1;
  assert public.review_game_draft(draft,v,true) = 'ok';
  assert public.review_game_draft(draft,v,true) = 'ok';
  assert (select published from madzone.games g where g.id = game);
  assert public.command_journal('desk-test','Игра опубликована','game')->'rows'->0->>'reviewVersion' = v::text;
  assert public.command_launches('desk-test')->0->>'id' = game::text;
  perform set_config('request.jwt.claims',player_claims,true);
  assert (public.game_operation_workspace(game)->>'snapshotAt')::bigint > 0;
  perform set_config('request.jwt.claims',deputy_claims,true);
  assert public.game_operation_workspace(game) is null;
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
