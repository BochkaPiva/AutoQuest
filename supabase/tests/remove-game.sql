-- After notification-fixture.sql. All changes, including the archive, roll back.
begin;
insert into auth.sessions(id,user_id,factor_id,aal) values
  ('e1200000-0000-4000-8000-000000000021','e1200000-0000-4000-8000-000000000001','e1200000-0000-4000-8000-000000000011','aal2'),
  ('e1200000-0000-4000-8000-000000000022','e1200000-0000-4000-8000-000000000002','e1200000-0000-4000-8000-000000000012','aal2');
insert into auth.mfa_amr_claims(id,session_id,authentication_method,created_at,updated_at) values
  (gen_random_uuid(),'e1200000-0000-4000-8000-000000000021','totp',now(),now()),
  (gen_random_uuid(),'e1200000-0000-4000-8000-000000000022','totp',now(),now());
insert into madzone.game_author_cities(city_slug,player_id,remaining_games) values
  ('notice-test','e1200000-0000-4000-8000-000000000003',1)
  on conflict (city_slug,player_id) do update set remaining_games = 1, expires_at = null;

do $$
declare
  owner_session text := '{"sub":"e1200000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2","session_id":"e1200000-0000-4000-8000-000000000021"}';
  city_session text := '{"sub":"e1200000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2","session_id":"e1200000-0000-4000-8000-000000000022"}';
  author_session text := '{"sub":"e1200000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal1"}';
  actor uuid := (author_session::jsonb->>'sub')::uuid;
  item uuid := gen_random_uuid();
  game uuid := gen_random_uuid();
  child uuid := gen_random_uuid();
  other_city uuid := 'e1200000-0000-4000-8000-000000000040';
  snapshot jsonb;
begin
  assert not has_function_privilege('anon','public.remove_game(uuid,boolean,jsonb)','execute');
  insert into madzone.game_drafts(id,author_id,city_slug,payload,quota_state)
    values (item,actor,'notice-test','{"title":"Draft"}','reserved');
  set local role authenticated;
  perform set_config('request.jwt.claims',author_session,true);
  snapshot := public.remove_game(item,true)->'details';
  assert snapshot->>'title' = 'Draft';
  reset role;
  update madzone.game_drafts set version = version + 1 where id = item;
  set local role authenticated;
  assert public.remove_game(item,true,snapshot)->>'state' = 'stale';
  snapshot := public.remove_game(item,true)->'details';
  assert public.remove_game(item,true,snapshot)->>'state' = 'removed';
  assert public.remove_game(item,true,snapshot)->>'state' = 'removed';
  assert public.game_builder_workspace(item)->>'draft' is null;
  reset role;
  assert (select quota_state is null from madzone.game_drafts where id = item);
  assert (select count(*) from madzone.platform_moderation_log where subject_id = item) = 1;

  item := gen_random_uuid();
  insert into madzone.games(id,city_slug,title,starts_at,registration_closes_at,published,ranked)
    values (game,'notice-test','Main',now()-interval '2 hours',now()-interval '3 hours',true,false);
  insert into madzone.game_drafts(id,author_id,city_slug,payload,review_state,game_id,quota_state)
    values (item,actor,'notice-test','{"title":"Main"}','approved',game,'charged');
  insert into madzone.game_routes(game_id,duration_minutes) values (game,60);
  insert into madzone.game_operators(game_id,user_id) values (game,actor);
  insert into madzone.game_entries(game_id,team_id) values (game,'e1200000-0000-4000-8000-000000000041');
  insert into madzone.games(id,city_slug,title,starts_at,registration_closes_at,published,ranked,game_kind,main_game_id)
    values (child,'notice-test','Prequel',now()-interval '5 hours',now()-interval '6 hours',true,false,'prequel',game);

  set local role authenticated;
  perform set_config('request.jwt.claims',city_session,true);
  begin perform public.remove_game(other_city,false); raise exception 'wrong city'; exception when insufficient_privilege then null; end;
  assert public.remove_game(game,false)->>'state' = 'linked';
  snapshot := public.remove_game(child,false)->'details';
  assert public.remove_game(child,false,snapshot)->>'state' = 'removed';
  perform set_config('request.jwt.claims',author_session,true);
  assert public.remove_game(game,false)->>'state' = 'admin_only';
  perform set_config('request.jwt.claims',owner_session,true);
  assert public.remove_game(other_city,false)->>'state' = 'running';
  reset role;
  insert into madzone.game_result_snapshots(game_id,title,city_slug,started_at,season_start,ranked,version,confirmed_at,confirmed_by)
    values (game,'Main','notice-test',now(),madzone.game_season_start(current_date),false,1,now(),actor);
  set local role authenticated;
  assert public.remove_game(game,false)->>'state' = 'official';
  reset role;
  delete from madzone.game_result_snapshots r where r.game_id = game;
  set local role authenticated;
  perform set_config('request.jwt.claims',replace(city_session,'aal2','aal1'),true);
  assert public.remove_game(game,false)->>'state' = 'mfa';
  perform set_config('request.jwt.claims',city_session,true);
  snapshot := public.remove_game(game,false)->'details';
  assert snapshot->>'entries' = '1' and snapshot->>'phase' = 'expired';
  reset role;
  update auth.mfa_amr_claims set updated_at = now() - interval '31 minutes'
    where session_id = 'e1200000-0000-4000-8000-000000000022' and authentication_method = 'totp';
  set local role authenticated;
  assert public.remove_game(game,false,snapshot)->>'state' = 'mfa';
  reset role;
  update auth.mfa_amr_claims set updated_at = now()
    where session_id = 'e1200000-0000-4000-8000-000000000022' and authentication_method = 'totp';
  update madzone.city_admins set expires_at = now() - interval '1 minute' where city_slug = 'notice-test';
  set local role authenticated;
  begin perform public.remove_game(game,false,snapshot); raise exception 'expired admin'; exception when insufficient_privilege then null; end;
  reset role;
  update madzone.city_admins set expires_at = null where city_slug = 'notice-test';
  assert (select g.published from madzone.games g where g.id = game);
  set local role authenticated;
  assert public.remove_game(game,false,snapshot)->>'state' = 'removed';
  perform set_config('request.jwt.claims',author_session,true);
  assert public.game_builder_workspace(item)->>'draft' is null;
  reset role;
  assert not madzone.is_game_operator(game);
  assert not exists(select 1 from madzone.game_clock(game,now()));
  assert exists(select 1 from madzone.game_entries e where e.game_id = game);
  assert (select d.quota_state = 'charged' and d.moderated_at is not null from madzone.game_drafts d where d.id = item);
  assert (select not g.published and g.moderated_at is not null from madzone.games g where g.id = game);
end $$;
rollback;
