-- Uses the two starters and the tied teams in onboarding-fixture.sql.
begin;

do $$
declare
  run uuid := 'd1150000-0000-4000-8000-000000000303';
  crew uuid := 'd1150000-0000-4000-8000-000000000302';
  rival uuid := 'd1150000-0000-4000-8000-000000000304';
  player uuid := 'd1150000-0000-4000-8000-000000000301';
  guest uuid := 'd1150000-0000-4000-8000-000000000201';
  second_run uuid := gen_random_uuid();
  third_run uuid := gen_random_uuid();
  first_read jsonb;
  other_card jsonb;
begin
  assert not has_function_privilege('anon','public.player_card(text)','execute');
  assert not has_table_privilege('authenticated','madzone.player_game_contributions','select');
  assert not has_function_privilege('authenticated','madzone.player_medal_progress(uuid)','execute');
  assert not has_function_privilege('authenticated','madzone.team_title_progress(uuid,text)','execute');
  perform set_config('request.jwt.claims', jsonb_build_object('sub', guest)::text, true);
  set local role authenticated;
  assert public.player_card()->'progression' @> '{"pairedFinishes":1,"guestFinishes":1,"participations":1}';
  other_card := public.player_card('rating_player_qa');
  assert other_card->'progression' = 'null'::jsonb;
  assert not (other_card->'team' ?| array['finishes','title','seasonTitles']);
  assert not (other_card->'experience' ? 'xp');
  reset role;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', player)::text, true);
  update madzone.teams set title_key = 'signal' where id = crew;
  first_read := public.player_card()->'progression';
  assert first_read @> '{"codes":3,"riddles":0,"finishes":1,"wins":1,"podiums":1,"participations":1,
    "eCodes":0,"eGames":0,"maxClasses":1,"maxECodes":0,"maxBonusCodes":1,
    "cleanFinishes":1,"pairedFinishes":1,"guestFinishes":0,"finishCities":1}';
  assert public.player_card()->'progression' = first_read;
  assert public.player_card()->'team' @> '{"finishes":1,"title":"signal","seasonTitles":[]}';
  assert public.team_profile() @> '{"finishes":1,"title":"signal","seasonTitles":[]}';

  -- Neither a solo contribution nor a dispatcher unlock is a partner.
  update madzone.room_riddle_solves set player_id = player where game_id = run;
  assert madzone.player_medal_progress(player)->'pairedFinishes' = '0';
  update madzone.room_riddle_solves set player_id = null where game_id = run;
  assert madzone.player_medal_progress(player)->'pairedFinishes' = '0';
  assert madzone.player_medal_progress(guest) @> '{"participations":0,"guestFinishes":1}';

  insert into madzone.game_stage_completion (game_id,stage_position,threshold,skip_limit,skip_penalty_seconds)
    values (run,1,2,1,60);
  insert into madzone.game_stage_actions values (run,crew,gen_random_uuid(),1,guest,'complete',0,now());
  assert madzone.player_medal_progress(guest) @> '{"participations":1,"cleanFinishes":1}';
  update madzone.game_stage_actions set kind = 'surrender' where game_id = run;
  assert madzone.player_medal_progress(player)->'cleanFinishes' = '0';
  update madzone.game_stage_actions set kind = 'skip_code', penalty_seconds = 60 where game_id = run;
  assert madzone.player_medal_progress(guest)->'cleanFinishes' = '0';
  delete from madzone.game_stage_actions where game_id = run;
  insert into madzone.game_stage_relief values (run,crew,1,1);
  assert madzone.player_medal_progress(guest) @> '{"participations":0,"cleanFinishes":0}';
  delete from madzone.game_stage_relief where game_id = run;
  perform madzone.record_game_audit(run,'incident_skip',crew,null,1);
  assert madzone.player_medal_progress(player)->'cleanFinishes' = '0';
  update madzone.game_audit_events set team_id = null, team_name = null
    where game_id = run and kind = 'incident_skip';
  insert into madzone.game_removed_stages values (run,1,'Global removal');
  assert public.player_card()->'progression' @> '{"participations":1,"maxClasses":1,"maxBonusCodes":1,"cleanFinishes":0}';
  delete from madzone.game_removed_stages where game_id = run;

  update madzone.game_codes set difficulty = 'E', is_bonus = true where game_id = run;
  insert into madzone.game_codes (game_id,stage_position,code,difficulty,camouflaged) values
    (run,1,'SP001','A',false), (run,1,'SP002','ABG',false),
    (run,1,'SP003','E',true), (run,1,'SP004','D',false);
  insert into madzone.room_finds (game_id,team_id,code,player_id,found_at)
    select run,crew,code,player,now() from madzone.game_codes where game_id = run and code like 'SP%';
  assert public.player_card()->'progression' @> '{"eCodes":3,"eGames":1,"maxECodes":3,"maxClasses":4,"maxBonusCodes":3}';

  -- Two more past protocols, one with an E code and initially no finish.
  insert into madzone.games (id,city_slug,title,starts_at,registration_closes_at,published,ranked)
    select id,'omsk','Winter route','2025-12-12 15:00+00','2025-12-12 14:00+00',true,true
    from unnest(array[second_run, third_run]) id;
  insert into madzone.game_result_snapshots (game_id,city_slug,title,started_at,season_start,ranked,version,confirmed_at)
    select id,city_slug,title,starts_at,'2025-12-01',ranked,0,now()
    from madzone.games where id in (second_run,third_run);
  insert into madzone.game_entries (game_id,team_id,locked_at) values (second_run,crew,now()),(third_run,crew,now());
  insert into madzone.game_starters (game_id,team_id,player_id,is_guest)
    values (second_run,crew,player,false),(third_run,crew,player,false);
  insert into madzone.game_routes (game_id,duration_minutes) values (second_run,90);
  insert into madzone.game_stages (game_id,position,title,task) values (second_run,1,'Test','Find');
  insert into madzone.game_codes (game_id,stage_position,code,difficulty) values (second_run,1,'RT001','E');
  insert into madzone.room_finds (game_id,team_id,code,player_id,found_at) values (second_run,crew,'RT001',player,now());
  assert public.player_card()->'progression' @> '{"eCodes":4,"eGames":2,"maxECodes":3,"participations":2,"finishes":1}';
  insert into madzone.game_result_teams (game_id,team_id,team_name,place,elapsed_seconds,points)
    values (second_run,crew,'Home',2,100,7), (second_run,rival,'Rival',2,100,7),
      (third_run,crew,'Home',2,100,7), (third_run,rival,'Rival',2,100,7);
  assert public.player_card()->'progression' @> '{"participations":2,"finishes":3,"finishCities":1}';
  assert public.team_profile()->'seasonTitles' = '[{"city":"Омск","startsOn":"2025-12-01","place":1}]';
  assert public.player_card()#>'{team,seasonTitles}' = public.team_profile()->'seasonTitles';
  update madzone.game_result_teams set points = 10, place = 1 where game_id = second_run and team_id = rival;
  assert public.team_profile()#>'{seasonTitles,0,place}' = '2';
  -- An ineligible competitor still has a place and can push the crew down the ranking.
  delete from madzone.game_result_teams where game_id = third_run and team_id = rival;
  update madzone.game_result_teams set points = 3, place = 4
    where game_id in (second_run, third_run) and team_id = crew;
  assert public.team_profile()#>'{seasonTitles,0,place}' = '2';
  assert madzone.team_title_progress(rival,null)->'seasonTitles' = '[]';
  update madzone.game_result_snapshots set ranked = false where game_id = third_run;
  assert public.team_profile() @> '{"finishes":3,"seasonTitles":[]}';
  update madzone.game_result_snapshots set ranked = true, city_slug = 'novosibirsk' where game_id = third_run;
  assert public.team_profile()->'seasonTitles' = '[]';
  assert public.player_card()#>'{progression,finishCities}' = '2';
  update madzone.game_result_snapshots set city_slug = 'omsk',
    season_start = madzone.game_season_start((now() at time zone 'Asia/Omsk')::date)
    where game_id in (run,second_run,third_run);
  assert public.team_profile()->'seasonTitles' = '[]';

  -- The synthetic finish has no room event to back it. The real find remains.
  delete from madzone.game_result_teams where game_id in (second_run,third_run);
  delete from madzone.game_result_snapshots where game_id in (second_run,third_run);
  assert public.player_card()->'progression' @> '{"eCodes":4,"eGames":2,"participations":2,"finishes":1}';
  insert into madzone.game_disqualifications values (run,crew,'No result');
  assert public.player_card()->'progression' @> '{"eCodes":1,"eGames":1,"maxECodes":1,"participations":1,"finishes":0}';
  assert public.team_profile() @> '{"finishes":0,"title":null,"seasonTitles":[]}';
end;
$$;

rollback;

-- The badge is a durable entitlement. Public cards only show explicitly pinned art.
begin;
delete from madzone.founding_players;
delete from madzone.player_looks where player_id in ('d1150000-0000-4000-8000-000000004003','e1200000-0000-4000-8000-000000000001');
do $$
declare
  veteran constant uuid := 'd1150000-0000-4000-8000-000000004003';
  later constant uuid := 'd1150000-0000-4000-8000-000000004001';
  admin_id constant uuid := 'e1200000-0000-4000-8000-000000000001';
begin
  assert not has_table_privilege('authenticated','madzone.founding_players','select');
  assert not has_function_privilege('authenticated','madzone.profile_extras(uuid)','execute');
  update public.profiles set nickname=nickname where id=veteran;
  update public.profiles set home_city=home_city where id=veteran;
  assert (select count(*)=1 from madzone.founding_players);
  insert into madzone.founding_players(seat) select generate_series(2,9);
  update public.profiles set nickname=nickname where id=admin_id;
  update public.profiles set nickname=nickname where id=later;
  assert (select count(*)=10 and count(player_id)=2 from madzone.founding_players);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',veteran,'role','authenticated')::text,true);
  assert public.player_card()#>>'{progression,oldGuard}'='1';
  assert public.save_player_look('lime','pulse','{old-guard}',0)=1;
  assert public.save_player_look('lime','pulse','{old-guard}',0)=1;
  begin
    perform public.save_player_look('lime','radar','{old-guard}',1);
    raise exception 'admin art leaked';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',later,'role','authenticated')::text,true);
  assert public.player_card('crew_ui_member')#>'{look,pins}'='["old-guard"]'::jsonb;
  assert public.player_card('crew_ui_member')#>'{progression,oldGuard}' is null;
  assert public.player_card()#>>'{progression,oldGuard}'='0';
  begin
    perform public.save_player_look('lime','orbit','{old-guard}',0);
    raise exception 'unearned badge';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'role','authenticated')::text,true);
  assert public.player_card()#>>'{progression,adminThemes}'='1';
  assert public.save_player_look('lime','prism','{}',0)=1;
  delete from madzone.platform_admins where player_id=admin_id;
  delete from madzone.city_admins where player_id=admin_id;
  assert public.player_card()#>>'{look,backdrop}'='plain';
end;
$$;
rollback;

-- Thresholds and public rendering share the exact same check used for writes.
begin;
do $$
declare
  sample madzone.player_looks;
  v record;
begin
  assert not has_function_privilege('authenticated','madzone.shard_medal(text,jsonb)','execute');
  assert not madzone.shard_medal('tempo-change','{"sprintFinishes":5}');
  assert not madzone.shard_medal('tempo-change','{"classicFinishes":4}');
  assert not madzone.shard_medal('clean-master','{"cleanFinishes":24}');
  assert not madzone.shard_medal('sync-crew','{"pairedFinishes":9}');
  for v in select * from (values
    ('tempo-change','apex','{"sprintFinishes":1,"classicFinishes":1}'::jsonb),
    ('clean-master','polar','{"cleanFinishes":25}'),
    ('sync-crew','duet','{"pairedFinishes":10}')
  ) as t(medal,scene,stats) loop
    sample := (null,'lime',v.scene,array[v.medal],1);
    assert madzone.visible_look(sample,v.stats) @> jsonb_build_object('pins',sample.pins,'backdrop',v.scene);
    assert madzone.visible_look(sample,'{}') = '{"accent":"lime","pins":[],"backdrop":"plain"}'::jsonb;
  end loop;
  for v in select * from (values
    ('distance','finishes',25),
    ('last-stop','finishes',50),
    ('century','finishes',100),
    ('prize-run','podiums',5),
    ('steady-podium','podiums',15),
    ('pedestal','podiums',30),
    ('city-elite','podiums',60),
    ('hat-trick','wins',3),
    ('pacesetter','wins',7),
    ('front-runner','wins',15),
    ('champion','wins',30),
    ('no-shortcuts','cleanFinishes',3),
    ('true-line','cleanFinishes',7),
    ('clear-run','cleanFinishes',15),
    ('in-tune','pairedFinishes',3),
    ('click-team','pairedFinishes',6),
    ('resonance','pairedFinishes',20),
    ('seat-swap','guestFinishes',3),
    ('friendly','guestFinishes',5),
    ('road-friend','guestFinishes',10),
    ('welcome','guestFinishes',20),
    ('landmark','classicFinishes',5),
    ('old-school','classicFinishes',25),
    ('classic-legend','classicFinishes',50),
    ('dash','sprintFinishes',5),
    ('full-throttle','sprintFinishes',25),
    ('lightning','sprintFinishes',50)
  ) as t(medal,metric,goal) loop
    sample := (null,'lime','plain',array[v.medal],1);
    assert madzone.visible_look(sample,jsonb_build_object(v.metric,v.goal-1))->'pins'='[]'::jsonb;
    assert madzone.visible_look(sample,jsonb_build_object(v.metric,v.goal))->'pins'=to_jsonb(sample.pins);
  end loop;
  sample := (null,'lime','zero',array['old-guard'],1);
  assert madzone.visible_look(sample,'{"oldGuard":1}') = '{"accent":"lime","pins":[],"backdrop":"plain"}'::jsonb;
  select player_id into strict sample.player_id from madzone.founding_players where player_id is not null limit 1;
  assert madzone.visible_look(sample,'{}') @> '{"pins":["old-guard"],"backdrop":"zero"}'::jsonb;
end;
$$;
rollback;

-- Admin access changes only cosmetics, never the earned badge list.
begin;
do $studio$
declare
  admin_id constant uuid := 'e1200000-0000-4000-8000-000000000001';
  sample madzone.player_looks;
  choice text;
begin
  assert madzone.profile_extras(admin_id)->>'adminThemes' = '1';
  sample := (admin_id,'pearl','polar',array['clean-master'],0);
  assert madzone.visible_look(sample,'{}') = '{"accent":"pearl","backdrop":"polar","pins":[]}'::jsonb;
  foreach choice in array array['radio','track','duet','apex','polar','zero','prism','radar'] loop
    sample.backdrop := choice;
    assert madzone.visible_look(sample,'{}')->>'backdrop' = choice;
  end loop;
  foreach choice in array array['ice','iris','rose','amber','blue','cherry','lemon','turquoise'] loop
    sample.accent := choice;
    assert madzone.visible_look(sample,'{}')->>'accent' = choice;
  end loop;
  sample.accent := 'invalid';
  sample.backdrop := 'invalid';
  assert madzone.visible_look(sample,'{}') = '{"accent":"lime","backdrop":"plain","pins":[]}'::jsonb;
  delete from madzone.player_looks where player_id=admin_id;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'role','authenticated')::text,true);
  assert public.save_player_look('cherry','polar','{}',0)=1;
  assert public.save_player_look('cherry','polar','{}',0)=1;
  assert public.player_card()#>>'{look,backdrop}' = 'polar';
  delete from madzone.platform_admins where player_id=admin_id;
  delete from madzone.city_admins where player_id=admin_id;
  sample := (admin_id,'cherry','polar','{}',1);
  assert madzone.visible_look(sample,'{"adminThemes":1}') = '{"accent":"lime","backdrop":"plain","pins":[]}'::jsonb;
  assert madzone.visible_look(sample,'{"finishes":1,"cleanFinishes":25}') = '{"accent":"cherry","backdrop":"polar","pins":[]}'::jsonb;
  foreach choice in array array['coral','mint'] loop
    sample.accent := choice;
    assert madzone.visible_look(sample,'{}')->>'accent' = choice;
  end loop;
end;
$studio$;
rollback;

-- Crew display and published starters. Auth fixture data is rolled back, including temporary roles.
begin;
do $crew$
declare
  crew uuid := gen_random_uuid(); race uuid := gen_random_uuid(); second_race uuid := gen_random_uuid();
  captain uuid := 'd1150000-0000-4000-8000-000000004004';
  deputy uuid := 'd1150000-0000-4000-8000-000000004005';
  guest uuid := 'd1150000-0000-4000-8000-000000004006';
  result jsonb;
begin
  assert not has_function_privilege('anon', 'public.game_crew_list(uuid)', 'execute');
  assert not has_function_privilege('authenticated', 'madzone.crew_record(uuid)', 'execute');
  insert into madzone.teams (id, name, city_slug, captain_id) values (crew, 'Полярный трек', 'omsk', captain);
  insert into madzone.team_members (team_id, user_id, is_deputy) values (crew,captain,false),(crew,deputy,true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', captain)::text, true);
  assert public.crew_showcase()->'record' @> '{"games":0,"mean":null,"recent":[]}';
  begin
    perform public.save_crew_display(crew,'{wins}',0);
    raise exception 'unearned medal saved';
  exception when raise_exception then assert sqlerrm = 'invalid_medal'; end;
  insert into madzone.games (id,city_slug,title,starts_at,registration_closes_at,published,ranked)
    values (race,'omsk','Polar','2025-12-10 15:00+00','2025-12-10 14:00+00',true,true),
      (second_race,'omsk','Track','2025-12-12 15:00+00','2025-12-12 14:00+00',true,false);
  insert into madzone.game_entries (game_id,team_id) values (race,crew);
  assert public.game_crew_list(race) = '[]'::jsonb;
  insert into madzone.game_starters (game_id,team_id,player_id,is_guest)
    values (race,crew,captain,false),(race,crew,guest,true);
  update madzone.game_entries set locked_at=now() where game_id=race;
  result := public.game_crew_list(race)->0;
  assert jsonb_array_length(result->'starters') = 2 and result->'starters' @> '[{"guest":true,"nickname":"other_crew_ui_signal"}]';
  assert result::text not like '%crew_ui_signal2%' and result::text not like '%' || guest || '%';
  update madzone.games set published=false where id=race;
  assert public.game_crew_list(race) = '[]'::jsonb;
  update madzone.games set published=true where id=race;
  insert into madzone.game_result_snapshots(game_id,city_slug,title,started_at,season_start,ranked,version,confirmed_at)
    select id,city_slug,title,starts_at,'2025-12-01',ranked,0,now() from madzone.games where id in (race,second_race);
  insert into madzone.game_result_teams(game_id,team_id,team_name,place,elapsed_seconds,points)
    values (race,crew,'Polar',1,600,10),(second_race,crew,'Polar',4,900,0);
  assert public.crew_showcase()->'record' @> '{"games":2,"mean":2.5,"best":1,"ranked":1,"points":10,"wins":1,"podiums":1}';
  assert public.crew_showcase()->'record'->'recent' = '[4,1]'::jsonb;
  assert public.save_crew_display(crew,'{wins,points,games}',0) = 1;
  assert public.save_crew_display(crew,'{wins,points,games}',0) = 1;
  begin
    perform public.save_crew_display(crew,'{wins,wins}',1);
    raise exception 'duplicate pin';
  exception when raise_exception then assert sqlerrm = 'invalid_medal'; end;
  begin
    perform public.save_crew_display(crew,'{wins,games,points,podiums}',1);
    raise exception 'fourth pin';
  exception when raise_exception then assert sqlerrm = 'invalid_medal'; end;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', deputy)::text, true);
  begin
    perform public.save_crew_display(crew,'{points}',0);
    raise exception 'overwrote a newer selection';
  exception when raise_exception then assert sqlerrm = 'stale_display'; end;
  assert public.save_crew_display(crew,'{wins}',1) = 2;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', guest)::text, true);
  assert public.crew_showcase() is null;
  assert jsonb_array_length(public.crew_showcase(crew)->'members') = 2;
  assert public.crew_showcase(crew)::text not like '%' || captain || '%';
  assert public.game_crew_list(race)->0->'record'->'pins' = '["wins"]'::jsonb;
  begin
    perform public.save_crew_display(crew,'{}',2);
    raise exception 'guest edited';
  exception when raise_exception then assert sqlerrm = 'not_captain'; end;
  insert into madzone.game_disqualifications(game_id,team_id,reason) values (race,crew,'Test');
  assert public.crew_showcase(crew)->'record' @> '{"wins":0,"games":1,"points":0,"mean":4}';
  delete from madzone.game_result_teams where game_id=second_race;
  assert public.crew_showcase(crew)->'record' @> '{"games":0,"recent":[]}';
end;
$crew$;
rollback;

-- The same visibility rules as in the full profile, with an explicit allowlist of returned fields.
begin;
do $mini$
declare
  viewer uuid := 'd1150000-0000-4000-8000-000000004003';
  subject uuid := 'd1150000-0000-4000-8000-000000004001';
  card jsonb; preview jsonb;
begin
  assert not has_function_privilege('anon','public.player_previews(text[])','execute');
  perform set_config('request.jwt.claims', jsonb_build_object('sub',viewer)::text, true);
  insert into madzone.player_looks(player_id,accent,backdrop,pins) values (subject,'mint','aurora','{unknown}')
    on conflict(player_id) do update set accent='mint',backdrop='aurora',pins='{unknown}';
  card := public.player_card('crew_ui_captain');
  preview := public.player_previews('{crew_ui_captain,crew_ui_captain,no_such_nickname}');
  assert preview = jsonb_build_object('crew_ui_captain',jsonb_build_object(
    'look', card->'look', 'avatarVersion',card->'avatarVersion'));
  assert preview->'crew_ui_captain'->'look' @> '{"accent":"mint","backdrop":"aurora","pins":[]}';
  assert preview::text not like '%unknown%';
  begin
    perform public.player_previews(array_fill('crew_ui_captain'::text,array[101]));
    raise exception 'unbounded query';
  exception when raise_exception then assert sqlerrm = 'too_many_players'; end;
end;
$mini$;
rollback;
