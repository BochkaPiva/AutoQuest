-- Local onboarding-fixture.sql and notification-fixture.sql.
begin;
insert into auth.sessions(id,user_id,factor_id,aal) values
  ('e1200000-0000-4000-8000-000000000022','e1200000-0000-4000-8000-000000000002','e1200000-0000-4000-8000-000000000012','aal2');
insert into auth.mfa_amr_claims(id,session_id,authentication_method,created_at,updated_at) values
  ('e1200000-0000-4000-8000-000000000032','e1200000-0000-4000-8000-000000000022','totp',now(),now());

do $$
declare
  author_session text := '{"sub":"e1200000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal1"}';
  city_session text := '{"sub":"e1200000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2","session_id":"e1200000-0000-4000-8000-000000000022"}';
  player uuid := 'd1150000-0000-4000-8000-000000000301';
  guest uuid := 'd1150000-0000-4000-8000-000000000201';
  crew uuid := 'd1150000-0000-4000-8000-000000000302';
  draft uuid;
  game uuid;
  payload jsonb;
  mode text;
  v integer;
begin
  assert madzone.player_medal_progress(player) @> '{"classicFinishes":0,"sprintFinishes":0,"shumSignals":0}';
  insert into madzone.game_author_cities(city_slug, player_id) values ('notice-test', (author_session::jsonb->>'sub')::uuid)
    on conflict (city_slug,player_id) do update set remaining_games = null, expires_at = null;
  foreach mode in array array['sprint','classic'] loop
    perform set_config('request.jwt.claims',author_session,true);
    draft := public.game_builder_create('notice-test','prequel');
    payload := (public.game_builder_workspace(draft)#>'{draft,payload}') || jsonb_build_object(
      'title','Контроль наград','meetingPoint','Вокзал','gameFormat',mode,'durationMinutes',30,
      'startsAt',to_char((now()+interval '2 days') at time zone 'Asia/Omsk','YYYY-MM-DD"T"HH24:MI'),
      'registrationClosesAt',to_char((now()+interval '1 day') at time zone 'Asia/Omsk','YYYY-MM-DD"T"HH24:MI'),
      'stages',jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'title','Этап','task','Задание',
        'pointLabel','Вокзал','codes','[{"value":"80023"},{"value":" 9081726 ","isBonus":true,"isShumSignal":true}]'::jsonb)));
    v := 1;
    if mode = 'sprint' then
      v := public.game_builder_save(draft,v,payload || '{"durationMinutes":91}');
      begin
        perform public.game_builder_publish(draft,v);
        raise exception 'Long sprint accepted';
      exception when raise_exception then assert sqlerrm = 'builder_invalid_game_format'; end;
      begin
        perform public.game_builder_check(draft,v,payload || '{"durationMinutes":29}');
        raise exception 'Short sprint accepted';
      exception when raise_exception then assert sqlerrm = 'builder_invalid_game_format'; end;
      begin
        perform public.game_builder_check(draft,v,payload || '{"gameFormat":"unrecognized"}');
        raise exception 'Unknown format accepted';
      exception when raise_exception then assert sqlerrm = 'builder_invalid_game_format'; end;
      begin
        perform public.game_builder_check(draft,v,jsonb_set(payload,'{stages,0,codes,0,isShumSignal}','true'));
        raise exception 'Two signals accepted';
      exception when raise_exception then assert sqlerrm = 'builder_invalid_shum_signal'; end;
      begin
        perform public.game_builder_check(draft,v,jsonb_set(payload,'{stages,0,codes,1,isShumSignal}','"true"'));
        raise exception 'String signal accepted';
      exception when raise_exception then assert sqlerrm = 'builder_invalid_shum_signal'; end;
      begin
        perform public.game_builder_check(draft,v,jsonb_set(payload,'{stages}',jsonb_build_array(
          (payload#>'{stages,0}') || '{"clockGate":"start","answers":["010"]}',payload#>'{stages,0}')));
        raise exception 'Clock gate signal accepted';
      exception when raise_exception then assert sqlerrm = 'builder_invalid_shum_signal'; end;
      begin
        perform public.game_builder_check(draft,v,jsonb_set(payload,'{stages,0,codes,0,value}','"AB123"'));
        raise exception 'Letter code accepted';
      exception when raise_exception then assert sqlerrm = 'builder_invalid_code'; end;
      begin
        perform public.game_builder_check(draft,v,jsonb_set(payload,'{stages,0,codes,1,value}','"12"'));
        raise exception 'Short bonus accepted';
      exception when raise_exception then assert sqlerrm = 'builder_invalid_code'; end;
      begin
        perform public.game_builder_check(draft,v,jsonb_set(payload,'{stages,0,codes,0,value}','123'));
        raise exception 'Numeric JSON value accepted instead of a string';
      exception when raise_exception then assert sqlerrm = 'builder_invalid_payload'; end;
      begin
        perform public.game_builder_check(draft,v,jsonb_set(payload,'{stages}',jsonb_build_array(
          (payload#>'{stages,0}') || '{"codes":[],"clockGate":"start","answers":["word"]}'::jsonb,payload#>'{stages,0}')));
        raise exception 'Text gate code accepted';
      exception when raise_exception then assert sqlerrm = 'builder_invalid_clock_answer', sqlerrm; end;
      assert public.game_builder_check(draft,v,payload || '{"durationMinutes":90}');
    end if;
    v := public.game_builder_save(draft,v,payload);
    game := public.game_builder_publish(draft,v);
    perform set_config('request.jwt.claims',city_session,true);
    assert public.review_game_draft(draft,v+1,true,null) = 'ok';
    perform set_config('request.jwt.claims',jsonb_build_object('sub',player)::text,true);
    assert public.game_catalog(null,null,game)::text not ilike '%9081726%';
    insert into madzone.game_entries(game_id,team_id,locked_at) values(game,crew,now());
    insert into madzone.game_starters(game_id,team_id,player_id,is_guest)
      values(game,crew,player,false),(game,crew,guest,true);
    insert into madzone.room_finds(game_id,team_id,code,player_id,found_at)
      values(game,crew,'9081726',player,now()),(game,crew,'9081726',guest,now()),(game,crew,'80023',guest,now())
      on conflict do nothing;
    if mode = 'sprint' then assert madzone.player_medal_progress(player)->'shumSignals' = '0'; end if;
    insert into madzone.game_result_snapshots(game_id,city_slug,title,started_at,season_start,ranked,version,confirmed_at)
      values(game,'notice-test','Контроль наград',now(),'2025-12-01',false,0,now());
    assert madzone.player_medal_progress(player)->'shumSignals' = '1';
    assert madzone.player_medal_progress(guest)->'shumSignals' = '0';
    if mode = 'sprint' then
      assert madzone.player_medal_progress(player)->'sprintFinishes' = '0';
      insert into madzone.game_removed_stages values(game,1,'Global removal');
      assert madzone.player_medal_progress(player)->'shumSignals' = '0';
      delete from madzone.game_removed_stages where game_id = game;
    end if;
    insert into madzone.game_result_teams(game_id,team_id,team_name,place,elapsed_seconds,points)
      values(game,crew,'Crew',1,1800,0);
  end loop;
  assert public.player_card()->'progression' @> '{"classicFinishes":1,"sprintFinishes":1,"shumSignals":1}';
  assert public.player_card()::text not ilike '%9081726%';
  assert madzone.player_medal_progress(guest) @> '{"classicFinishes":1,"sprintFinishes":1,"shumSignals":0}';
  insert into madzone.game_disqualifications values(game,crew,'No result');
  assert madzone.player_medal_progress(player) @> '{"classicFinishes":0,"sprintFinishes":1,"shumSignals":1}';
end;
$$;
rollback;
