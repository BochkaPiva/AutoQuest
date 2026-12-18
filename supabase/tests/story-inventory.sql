-- Isolated gameplay regression. No browser sessions, live crews or published games are changed.
begin;
do $$
declare
  host uuid := gen_random_uuid();
  finder uuid := gen_random_uuid();
  mate uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  run_id uuid := gen_random_uuid();
  draft_id uuid := gen_random_uuid();
  north uuid := gen_random_uuid();
  south uuid := gen_random_uuid();
  part1 uuid := gen_random_uuid();
  part2 uuid := gen_random_uuid();
  bundle uuid := gen_random_uuid();
  later uuid := gen_random_uuid();
  medium uuid := gen_random_uuid();
  station uuid := gen_random_uuid();
  extra uuid := gen_random_uuid();
  reply jsonb;
  data jsonb;
  invalid jsonb;
begin
  insert into auth.users (id, email, email_confirmed_at)
    select id, id::text||'@story.test', now() from unnest(array[host,finder,mate,outsider]) t(id);
  insert into madzone.entry_acceptances(player_id, kind, version)
    select a.id, doc.kind, doc.version from unnest(array[host,finder,mate,outsider]) a(id)
    cross join madzone.entry_documents doc where doc.is_current and doc.kind in ('rules','consent');
  insert into public.profiles (id,nickname,home_city)
    values(host,'story_host','omsk'),(finder,'story_finder','omsk'),(mate,'story_mate','omsk'),(outsider,'story_outsider','omsk');
  insert into madzone.teams(id,name) values(north,'Story North'),(south,'Story South');
  insert into madzone.games(id,city_slug,title,starts_at,registration_closes_at,published)
    values(run_id,'omsk','Эфир',now(),now(),true);
  insert into madzone.game_routes(game_id,duration_minutes,manual_start,numeric_codes) values(run_id,30,true,true);
  insert into madzone.game_stages(game_id,position,title,task)
    values(run_id,1,'Эфир','Найдите запись'),(run_id,2,'Финал','Что произошло?');
  insert into madzone.game_codes(game_id,stage_position,code)
    values(run_id,1,'001'),(run_id,2,'9999');
  insert into madzone.game_stage_points(game_id,stage_position,point_label,latitude,longitude,riddle,riddle_answers)
    values(run_id,1,'Площадь',54.99,73.37,'Какой свет?',array['red']);
  insert into madzone.game_entries(game_id,team_id,locked_at) values(run_id,north,now()),(run_id,south,now());
  insert into madzone.game_starters(game_id,team_id,player_id,is_guest)
    values(run_id,north,finder,false),(run_id,north,mate,true),(run_id,south,outsider,false);
  insert into madzone.game_operators(game_id,user_id) values(run_id,host);
  perform set_config('request.jwt.claim.sub',host::text,true);
  insert into madzone.game_author_cities(city_slug,player_id) values('omsk',host);
  data := jsonb_build_object('stages',jsonb_build_array(
    jsonb_build_object('id',station,'channel',jsonb_build_object(
      'mode','shared','roles',jsonb_build_array(jsonb_build_object('title','A','text','read')),
      'intro','call','ending','done','answer','yellow','required',false),
      'story',jsonb_build_array(
        jsonb_build_object('id',part1,'title','Ticket','text','Keep me','kind','token','source','secret',
          'code','9081726','reaction','Shum','reveal','Unlocked','media',jsonb_build_object(
            'id',medium,'mime','application/pdf','bytes',4096,'private','no_leak')),
        jsonb_build_object('id',part2,'title','Second','text','Listen','kind','fragment','source','channel'),
        jsonb_build_object('id',bundle,'title','Archive','text','Found','kind','key','source','set',
          'requires',jsonb_build_array(part1,part2)))),
    jsonb_build_object('channel',jsonb_build_object(
      'mode','individual','roles',jsonb_build_array(
        jsonb_build_object('title','A','text','one','answer','blue'),
        jsonb_build_object('title','B','text','two','answer','orange')),
      'intro','call','ending','done','required',false),
      'story',jsonb_build_array(
      jsonb_build_object('id',later,'title','Later','text','Later text','kind','tool','source','set',
        'requires',jsonb_build_array(bundle,part2)),
      jsonb_build_object('id',extra,'title','Map','text','Direction','kind','clue','source','secret',
        'code','7092634','reveal','North')))));
  insert into madzone.game_drafts(id,city_slug,author_id,payload,game_id)
    values(draft_id,'omsk',host,data,run_id);
  insert into madzone.game_media(id,draft_id,stage_id,slot,mime,bytes,ready)
    values(medium,draft_id,station,'channel','application/pdf',4096,true);
  -- Pending review and approval enforce the same draft contract.
  foreach invalid in array array[
    jsonb_set(data,'{stages,0,story,0,code}','"AB123"'),
    jsonb_set(data,'{stages,0,story,0,code}','"12345678"'),
    jsonb_set(data,'{stages,0,story,0,code}','"9999"'),
    jsonb_set(data,'{stages,1,story,1,code}','"9081726"'),
    jsonb_set(data,'{stages,0,story,2,requires,1}',to_jsonb(extra)),
    jsonb_set(data,'{stages,0,story,2,requires,1}',to_jsonb(bundle)),
    jsonb_set(data,'{stages,0,story,2,requires,1}',to_jsonb(part1)),
    jsonb_set(data,'{stages,0,story,1,id}',to_jsonb(part1)),
    jsonb_set(data,'{stages,0,story,0,media,id}',to_jsonb(gen_random_uuid())),
    data #- '{stages,0,channel}'
  ] loop
    begin
      update madzone.game_drafts set payload=invalid,review_state='pending' where id=draft_id;
      raise exception 'invalid story passed review checks';
    exception when raise_exception then
      if sqlerrm not in ('invalid_story','builder_invalid_media') then raise; end if;
    end;
  end loop;
  assert not has_table_privilege('authenticated','madzone.story_items','select');
  assert not has_table_privilege('authenticated','madzone.story_finds','insert');
  assert not has_function_privilege('anon','public.use_story_item(uuid,uuid,integer)','execute');
  assert not has_function_privilege('authenticated','madzone.collect_story_sets(uuid,uuid,integer)','execute');
  update madzone.game_drafts set review_state='pending' where id=draft_id;
  update madzone.game_drafts set review_state='approved' where id=draft_id;
  assert public.operate_game(run_id,'start',0)='ok';
  update madzone.game_run_control set started_at=statement_timestamp()-interval '1 minute' where game_id=run_id;
  assert not exists(select 1 from jsonb_array_elements(public.game_operation_workspace(run_id)->'teams') r
    where r ? 'channelProgress');
  perform set_config('request.jwt.claim.sub',finder::text,true);
  assert public.game_operation_workspace(run_id) is null;
  assert public.game_room(run_id)->>'numericCodes'='true';
  assert public.submit_game_room_code(run_id,1,'AB123')->>'result'='format';
  assert public.submit_game_room_code(run_id,1,'12')->>'result'='format';
  assert public.submit_game_room_code(run_id,1,'12345678')->>'result'='format';
  assert public.submit_game_room_code(run_id,1,'9081726')->>'result'='riddle_required';
  assert public.submit_game_room_riddle(run_id,1,'red')->>'result'='point_opened';
  assert public.game_media_stream(run_id,1,'story',medium) is null;
  assert public.game_room(run_id)::text !~* '9081726|7092634|Unlocked|Ticket';
  reply := public.submit_game_room_code(run_id,1,'9081726');
  assert reply->>'result'='secret' and reply#>>'{room,found}'='0' and reply#>>'{room,inventory,0,finder}'='story_finder';
  assert reply#>>'{room,inventory,0,usable}'='true' and reply#>>'{room,inventory,0,reaction}'='Shum';
  assert reply::text !~* '9081726|7092634|Unlocked|no_leak|Archive';
  assert public.submit_game_room_code(run_id,1,'9081726')->>'result'='duplicate';
  assert public.submit_game_room_code(run_id,1,'7092634')->>'result'='incorrect';
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  assert public.game_room(run_id)->'inventory' is null;
  assert public.game_media_stream(run_id,1,'story',medium) is null;
  assert public.submit_game_room_riddle(run_id,1,'red')->>'result'='point_opened';
  assert public.use_story_item(run_id,part1,1)->>'result'='closed';
  perform set_config('request.jwt.claim.sub',host::text,true);
  select r into reply from jsonb_array_elements(public.game_operation_workspace(run_id)->'teams') r
    where r->>'id'=north::text;
  assert reply->>'storyCount'='1' and reply#>>'{channelProgress,occupied}'='0';
  assert public.operate_game(run_id,'pause',1)='ok';
  perform set_config('request.jwt.claim.sub',mate::text,true);
  assert public.game_room(run_id)#>>'{inventory,0,id}'=part1::text;
  assert public.use_story_item(run_id,part1,1)->>'result'='closed';
  assert public.submit_game_room_code(run_id,1,'001')->>'result'='paused';
  perform set_config('request.jwt.claim.sub',host::text,true);
  assert public.operate_game(run_id,'resume',2)='ok';
  perform set_config('request.jwt.claim.sub',mate::text,true);
  assert public.game_media_stream(run_id,1,'story',medium)->>'path'=draft_id::text||'/'||medium::text;
  assert public.game_media_stream(run_id,2,'story',medium) is null;
  assert public.game_media_stream(run_id,1,'channel',medium) is null;
  assert public.use_story_item(run_id,part1,2)->>'result'='closed';
  set local role authenticated;
  reply := public.use_story_item(run_id,part1,1);
  reset role;
  assert reply->>'result'='ok' and reply#>>'{room,inventory,0,reveal}'='Unlocked' and reply#>>'{room,inventory,0,used}'='true';
  perform set_config('request.jwt.claim.sub',finder::text,true);
  assert public.use_story_item(run_id,part1,1)->>'result'='used';
  assert (select used_by=mate from madzone.story_finds where game_id=run_id and item_id=part1);
  reply := public.game_second_channel(run_id,1,'join:1',0,'');
  assert jsonb_array_length(reply#>'{room,inventory}')=1;
  reply := public.game_second_channel(run_id,1,'answer:1',1,'yellow');
  assert reply->>'result'='ok' and jsonb_array_length(reply#>'{room,inventory}')=3;
  assert (reply#>'{room,inventory,2,requires}') @> jsonb_build_array(part1,part2);
  perform set_config('request.jwt.claim.sub',host::text,true);
  select r into reply from jsonb_array_elements(public.game_operation_workspace(run_id)->'teams') r
    where r->>'id'=north::text;
  assert reply->>'storyCount'='3' and reply->'channelProgress'=
    '{"occupied":1,"total":1,"individual":false,"answered":1,"solved":true,"required":false}'::jsonb;
  assert reply::text !~* 'yellow|9081726|Unlocked|Archive';
  perform set_config('request.jwt.claim.sub',finder::text,true);
  assert public.use_story_item(run_id,bundle,1)->>'result'='closed';
  perform set_config('request.jwt.claim.sub',mate::text,true);
  reply := public.submit_game_room_code(run_id,1,'001');
  assert reply#>>'{room,stage,position}'='2' and reply#>>'{room,inventory,3,id}'=later::text;
  assert public.submit_game_room_code(run_id,1,'9081726')->>'result'='duplicate';
  assert public.submit_game_room_code(run_id,1,'7092634')->>'result'='stage_changed';
  assert public.submit_game_room_code(run_id,2,'7092634')->>'result'='secret';
  assert public.game_media_stream(run_id,1,'story',medium) is not null;
  assert public.game_second_channel(run_id,2,'join:1',0,'')->>'result'='ok';
  reply := public.game_second_channel(run_id,2,'answer:1',1,'blue');
  perform set_config('request.jwt.claim.sub',host::text,true);
  select r into reply from jsonb_array_elements(public.game_operation_workspace(run_id)->'teams') r
    where r->>'id'=north::text;
  assert reply->>'storyCount'='5' and reply->'channelProgress'=
    '{"occupied":1,"total":2,"individual":true,"answered":1,"solved":false,"required":false}'::jsonb;
  assert reply::text !~* 'blue|orange';
  perform set_config('request.jwt.claim.sub',mate::text,true);
  reply := public.submit_game_room_code(run_id,2,'9999');
  assert reply#>>'{room,phase}'='finished' and reply#>>'{room,found}'='2';
  assert jsonb_array_length(reply#>'{room,inventory}')=5;
  assert public.use_story_item(run_id,extra,2)->>'result'='closed';
  assert public.game_room(run_id)#>>'{inventory,4,reveal}' is null;
  -- The second crew can finish normally without participating at all.
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  assert public.submit_game_room_code(run_id,1,'001')->>'result'='accepted';
  assert public.submit_game_room_code(run_id,2,'9081726')->>'result'='incorrect';
  reply := public.submit_game_room_code(run_id,2,'9999');
  assert reply#>>'{room,phase}'='finished' and reply#>'{room,inventory}' is null;
  perform set_config('request.jwt.claim.sub',host::text,true);
  assert not exists(select 1 from jsonb_array_elements(public.game_operation_workspace(run_id)->'teams') r
    where r ? 'channelProgress');
end $$;
rollback;
