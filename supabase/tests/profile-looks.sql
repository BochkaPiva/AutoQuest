-- After team-ui-fixture.sql in the disposable local database.
begin;

do $$
begin
  assert not has_table_privilege('authenticated','madzone.player_looks','select');
  assert not has_table_privilege('authenticated','madzone.player_looks','update');
  assert not has_function_privilege('anon','public.save_player_look(text,text,text[],integer)','execute');
  assert not has_function_privilege('anon','public.save_team_accent(uuid,text,text)','execute');
  assert madzone.allowed_profile_medal('rare-find','{"eGames":2,"eCodes":3}');
  assert not madzone.allowed_profile_medal('rare-find','{"eGames":1,"eCodes":3}');
  assert not madzone.allowed_profile_medal('rare-find','{"eGames":2,"eCodes":2}');
  assert not madzone.allowed_profile_medal('unknown','{}');
  assert madzone.visible_look((null,'pearl','radio',array['on-air','finish','first-trace'],1)::madzone.player_looks,
    '{"riddles":1,"codes":2}') = '{"accent":"lime","backdrop":"radio","pins":["on-air","first-trace"]}'::jsonb;
end;
$$;

delete from madzone.player_looks where player_id='d1150000-0000-4000-8000-000000004003';
update madzone.teams set profile_accent='lime' where id='d1150000-0000-4000-8000-000000004100';
set local role authenticated;
set local "request.jwt.claims"='{"sub":"d1150000-0000-4000-8000-000000004003","role":"authenticated"}';

do $$
declare
  crew uuid := (public.team_profile()->>'id')::uuid;
begin
  assert crew='d1150000-0000-4000-8000-000000004100'::uuid;
  assert public.save_player_look('lime','city','{}',0)=1;
  assert public.save_player_look('lime','city','{}',0)=1;
  assert public.player_card()->>'lookRevision'='1';
  begin
    perform public.save_player_look('lime','plain','{}',0);
    raise exception 'stale edit';
  exception when serialization_failure then null; end;
  begin
    perform public.save_player_look('pearl','plain','{}',1);
    raise exception 'locked accent';
  exception when insufficient_privilege then null; end;
  begin
    perform public.save_player_look('lime','radio','{}',1);
    raise exception 'locked backdrop';
  exception when insufficient_privilege then null; end;
  begin
    perform public.save_player_look('lime','city','{first-trace}',1);
    raise exception 'unearned medal';
  exception when insufficient_privilege then null; end;
  begin
    perform public.save_player_look('lime','city','{finish,finish}',1);
    raise exception 'duplicate pin';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.save_player_look('lime','city','{finish,on-air,podium,first-trace}',1);
    raise exception 'too many pins';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.save_team_accent(crew,'ice','lime');
    raise exception 'member cannot change the crew accent';
  exception when insufficient_privilege then null; end;
end;
$$;

set local "request.jwt.claims"='{"sub":"d1150000-0000-4000-8000-000000004001","role":"authenticated"}';
do $$
declare
  card jsonb := public.player_card('crew_ui_member');
  crew uuid := (public.team_profile()->>'id')::uuid;
begin
  assert card->'look'='{"accent":"lime","backdrop":"city","pins":[]}'::jsonb;
  assert (card->>'progression') is null and not card ? 'lookRevision';
  assert not (card->'experience') ? 'xp';
  assert public.save_team_accent(crew,'ice','lime')='ice';
  assert public.save_team_accent(crew,'ice','lime')='ice';
  begin
    perform public.save_team_accent(gen_random_uuid(),'ice','lime');
    raise exception 'different team';
  exception when insufficient_privilege then null; end;
end;
$$;

set local "request.jwt.claims"='{"sub":"d1150000-0000-4000-8000-000000004002","role":"authenticated"}';
do $$
declare
  crew uuid := (public.team_profile()->>'id')::uuid;
begin
  begin
    perform public.save_team_accent(crew,'rose','lime');
    raise exception 'stale crew edit';
  exception when serialization_failure then null; end;
  assert public.save_team_accent(crew,'rose','ice')='rose';
  assert public.team_profile()->>'accent'='rose';
end;
$$;
rollback;
