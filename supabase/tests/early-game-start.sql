-- After notification-fixture.sql. All sessions and games roll back.
begin;
insert into auth.sessions(id,user_id,factor_id,aal) values
  ('e1200000-0000-4000-8000-000000000021','e1200000-0000-4000-8000-000000000001','e1200000-0000-4000-8000-000000000011','aal2'),
  ('e1200000-0000-4000-8000-000000000022','e1200000-0000-4000-8000-000000000002','e1200000-0000-4000-8000-000000000012','aal2');

do $$
declare
  owner_session text := '{"sub":"e1200000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2","session_id":"e1200000-0000-4000-8000-000000000021"}';
  city_session text := '{"sub":"e1200000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2","session_id":"e1200000-0000-4000-8000-000000000022"}';
  author_session text := '{"sub":"e1200000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal1"}';
  player_session text := '{"sub":"e1200000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal1"}';
  crew uuid := 'e1200000-0000-4000-8000-000000000041';
  assigned uuid := gen_random_uuid();
  city_run uuid := gen_random_uuid();
  other_city uuid := gen_random_uuid();
  run_id uuid;
  scheduled timestamptz := clock_timestamp() + interval '2 days';
  actual timestamptz;
  snapshot jsonb;
begin
  foreach run_id in array array[assigned,city_run,other_city] loop
    insert into madzone.games(id,city_slug,title,starts_at,registration_closes_at,published,game_kind)
      values (run_id,case when run_id = other_city then 'notice-other' else 'notice-test' end,
        'Проверка старта',scheduled,scheduled,true,case when run_id = city_run then 'prequel' else 'main' end);
    insert into madzone.game_routes(game_id,duration_minutes,manual_start) values(run_id,90,true);
    insert into madzone.game_operators(game_id,user_id) values(run_id,'e1200000-0000-4000-8000-000000000003');
    if run_id = city_run then
      perform set_config('request.jwt.claims',city_session,true);
      assert public.operate_game(run_id,'start',0) = 'no_teams';
    end if;
    insert into madzone.game_entries(game_id,team_id,locked_at) values(run_id,crew,now());
    insert into madzone.game_starters(game_id,team_id,player_id,is_guest)
      values(run_id,crew,'e1200000-0000-4000-8000-000000000004',false);
    if run_id = city_run then
      assert public.operate_game(run_id,'start',0) = 'incomplete_route';
      assert (select registration_closes_at = scheduled from madzone.games where id = run_id);
    end if;
    insert into madzone.game_stages(game_id,position,title,task) values(run_id,1,'Тайная точка','Сверьте отметки');
    insert into madzone.game_codes(game_id,stage_position,code) values(run_id,1,'00765');
  end loop;

  perform set_config('request.jwt.claims',player_session,true);
  assert public.game_operation_workspace(city_run) is null;
  assert public.operate_game(city_run,'start',0) = 'forbidden';

  perform set_config('request.jwt.claims',author_session,true);
  assert public.game_operation_workspace(assigned)->>'adminStart' = 'false';
  assert public.operate_game(assigned,'start',0) = 'too_early';
  update madzone.games set starts_at = scheduled - interval '47 hours',
    registration_closes_at = scheduled - interval '47 hours' where id = assigned;
  assert public.operate_game(assigned,'start',0) = 'ok';
  assert public.operate_game(assigned,'start',0) = 'stale';

  perform set_config('request.jwt.claims',replace(city_session,'aal2','aal1'),true);
  assert public.operate_game(city_run,'start',0) = 'forbidden';
  perform set_config('request.jwt.claims',city_session,true);
  assert public.game_operation_workspace(other_city) is null;
  assert public.operate_game(other_city,'start',0) = 'forbidden';
  assert public.operator_games() @> jsonb_build_array(jsonb_build_object('id',city_run,'startOnly',true));
  snapshot := public.game_operation_workspace(city_run);
  assert snapshot->>'adminStart' = 'true' and snapshot->>'startOnly' = 'true';
  assert snapshot->>'crewCount' = '1' and snapshot->>'routeReady' = 'true';
  assert snapshot->'teams' = '[]'::jsonb and snapshot->'stages' = '[]'::jsonb;
  update madzone.city_admins set expires_at = now() - interval '1 minute' where city_slug = 'notice-test';
  assert public.game_operation_workspace(city_run) is null;
  assert public.operate_game(city_run,'start',0) = 'forbidden';
  update madzone.city_admins set expires_at = null where city_slug = 'notice-test';
  assert public.operate_game(city_run,'start',0) = 'ok';
  assert public.operate_game(city_run,'pause',1) = 'forbidden';
  assert not exists(select from madzone.game_operators where game_id = city_run and user_id = auth.uid());
  perform set_config('test.city_run',city_run::text,true);

  perform set_config('request.jwt.claims',owner_session,true);
  update madzone.games set published = false where id = other_city;
  assert public.game_operation_workspace(other_city) is null;
  assert public.operate_game(other_city,'start',0) = 'forbidden';
  update madzone.games set published = true where id = other_city;
  insert into madzone.game_operators(game_id,user_id) values(other_city,auth.uid());
  assert public.game_operation_workspace(other_city)->>'adminStart' = 'true';
  assert public.operate_game(other_city,'start',0) = 'ok';
  assert public.operate_game(other_city,'pause',1) = 'ok';

  foreach run_id in array array[assigned,city_run,other_city] loop
    select started_at into actual from madzone.game_run_control where game_id = run_id;
    assert (select registration_closes_at = actual and starts_at > actual from madzone.games where id = run_id);
    assert (select count(*)=1 from madzone.game_operation_log where game_id = run_id and action='start');
    assert (select deadline = actual + interval '90 minutes' from madzone.game_clock(run_id,clock_timestamp()));
    assert public.operate_game(run_id,'start',0) = 'stale';
  end loop;
  perform set_config('request.jwt.claims',city_session,true);
end;
$$;

-- Read models take a snapshot at the start of the statement, so use a new statement after kickoff.
do $$
declare city_run uuid := current_setting('test.city_run')::uuid;
begin
  assert not (public.operator_games() @> jsonb_build_array(jsonb_build_object('id',city_run)));
  assert public.game_operation_workspace(city_run)->>'phase' = 'active';
end;
$$;
rollback;
