-- Run locally after notification-fixture.sql.
begin;
insert into auth.sessions(id,user_id,factor_id,aal) values
  ('e1200000-0000-4000-8000-000000000022','e1200000-0000-4000-8000-000000000002','e1200000-0000-4000-8000-000000000012','aal2');
insert into auth.mfa_amr_claims(id,session_id,authentication_method,created_at,updated_at) values
  ('e1200000-0000-4000-8000-000000000032','e1200000-0000-4000-8000-000000000022','totp',now(),now());

do $$
declare
  author_session text := '{"sub":"e1200000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal1"}';
  city_session text := '{"sub":"e1200000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2","session_id":"e1200000-0000-4000-8000-000000000022"}';
  main_id uuid := gen_random_uuid();
  other_city uuid := gen_random_uuid();
  draft uuid;
  prequel uuid;
  payload jsonb;
  v integer;
begin
  assert not has_function_privilege('anon','public.game_builder_create(text,text)','execute');
  insert into madzone.game_author_cities(city_slug, player_id) values ('notice-test', (author_session::jsonb->>'sub')::uuid)
    on conflict (city_slug,player_id) do update set remaining_games = null, expires_at = null;
  insert into madzone.games (id,city_slug,title,starts_at,registration_closes_at,published) values
    (main_id,'notice-test','Премьера',now()+interval '10 days',now()+interval '9 days',true),
    (other_city,'notice-other','Другой город',now()+interval '10 days',now()+interval '9 days',true);
  perform set_config('request.jwt.claims',author_session,true);
  update madzone.games set cover_path = '/images/game-covers/night-street.webp' where id = main_id;
  draft := public.game_builder_create('notice-test');
  assert public.game_builder_workspace(draft)#>>'{draft,payload,gameKind}' = 'main';
  draft := public.game_builder_create('notice-test','prequel');
  assert public.game_builder_workspace(draft)#>'{draft,mainGames}' @> jsonb_build_array(jsonb_build_object('id',main_id));
  assert not (public.game_builder_workspace(draft)#>'{draft,mainGames}' @> jsonb_build_array(jsonb_build_object('id',other_city)));
  payload := (public.game_builder_workspace(draft)#>'{draft,payload}') || jsonb_build_object(
    'title','Вступление','meetingPoint','Точка сбора','cover','night-city',
    'startsAt',to_char((now()+interval '2 days') at time zone 'Asia/Omsk','YYYY-MM-DD"T"HH24:MI'),
    'registrationClosesAt',to_char((now()+interval '1 day') at time zone 'Asia/Omsk','YYYY-MM-DD"T"HH24:MI'),
    'stages',jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'title','Этап','task','Задание',
      'pointLabel','Вокзал','codes',jsonb_build_array(jsonb_build_object('value','AB123','difficulty','A')))));
  assert payload->>'gameKind' = 'prequel';
  assert public.game_builder_check(draft,1,payload);
  begin
    perform public.game_builder_save(draft,1,payload || jsonb_build_object('gameKind','main','mainGameId',main_id));
    raise exception 'main game linked as a prequel';
  exception when check_violation then null; end;
  begin
    perform public.game_builder_check(draft,1,payload || jsonb_build_object('mainGameId',main_id,
      'startsAt',to_char((now()+interval '12 days') at time zone 'Asia/Omsk','YYYY-MM-DD"T"HH24:MI')));
    raise exception 'late prequel accepted';
  exception when raise_exception then assert sqlerrm = 'builder_invalid_main_game'; end;
  begin
    perform public.game_builder_check(draft,1,payload || jsonb_build_object('mainGameId',other_city));
    raise exception 'cross-city link accepted';
  exception when raise_exception then assert sqlerrm = 'builder_invalid_main_game'; end;
  payload := payload || jsonb_build_object('mainGameId',main_id);
  v := public.game_builder_save(draft,1,payload);
  assert public.game_builder_save(draft,1,payload) = v;
  prequel := public.game_builder_publish(draft,v);
  assert public.game_builder_publish(draft,v) = prequel;
  assert public.game_catalog(null,null,prequel) = '[]'::jsonb;
  assert public.game_catalog(null,null,main_id)#>'{0,prequels}' = '[]'::jsonb;
  assert public.game_draft_review_preview(draft) is null;
  perform set_config('request.jwt.claims',city_session,true);
  assert public.game_draft_review_preview(draft)#>>'{mainGame,id}' = main_id::text;
  update madzone.games set published = false where id = main_id;
  begin
    perform public.review_game_draft(draft,v+1,true,null);
    raise exception 'hidden link accepted';
  exception when raise_exception then assert sqlerrm = 'builder_invalid_main_game'; end;
  update madzone.games set published = true where id = main_id;
  assert public.review_game_draft(draft,v+1,true,null) = 'ok';
  assert public.review_game_draft(draft,v+1,true,null) = 'ok';
  perform set_config('request.jwt.claims',author_session,true);
  assert public.game_catalog(null,null,prequel)#>>'{0,gameKind}' = 'prequel';
  assert public.game_catalog(null,null,prequel)#>>'{0,mainGame,id}' = main_id::text;
  assert public.game_catalog(null,null,prequel)#>>'{0,mainGame,coverPath}' = '/images/game-covers/night-street.webp';
  assert public.game_catalog(null,null,main_id)#>>'{0,prequels,0,id}' = prequel::text;
  assert public.game_catalog(null,null,main_id)#>>'{0,prequels,0,coverPath}' = '/images/game-covers/night-city.webp';
  insert into madzone.telegram_connections(player_id, chat_id) values ((author_session::jsonb->>'sub')::uuid,99112013003);
  assert public.telegram_mini_catalog(99112013003,(author_session::jsonb->>'sub')::uuid)->'games'
    @> jsonb_build_array(jsonb_build_object('id',prequel,'gameKind','prequel','mainGame',jsonb_build_object('id',main_id)));
  assert exists (select from madzone.game_routes where game_id = prequel);
  assert not exists (select from madzone.game_operators where game_id = main_id);
  draft := public.game_builder_create('notice-test','prequel');
  assert not (public.game_builder_workspace(draft)#>'{draft,mainGames}' @> jsonb_build_array(jsonb_build_object('id',prequel)));
  begin
    perform public.game_builder_check(draft,1,payload || jsonb_build_object('mainGameId',prequel,
      'startsAt',to_char((now()+interval '36 hours') at time zone 'Asia/Omsk','YYYY-MM-DD"T"HH24:MI')));
    raise exception 'chained prequel accepted';
  exception when raise_exception then assert sqlerrm = 'builder_invalid_main_game'; end;
  update madzone.games set published = false where id = main_id;
  assert public.game_catalog(null,null,prequel)#>'{0,mainGame}' = 'null'::jsonb;
  update madzone.games set published = false where id = prequel;
end;
$$;
rollback;
