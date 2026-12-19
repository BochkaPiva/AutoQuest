-- Local only, after notification-fixture.sql. No fresh-TOTP event is needed for routine edits.
begin;
insert into auth.sessions(id,user_id,factor_id,aal) values
  ('e1200000-0000-4000-8000-000000000021','e1200000-0000-4000-8000-000000000001','e1200000-0000-4000-8000-000000000011','aal2'),
  ('e1200000-0000-4000-8000-000000000022','e1200000-0000-4000-8000-000000000002','e1200000-0000-4000-8000-000000000012','aal2');
delete from madzone.game_author_cities where player_id in (
  'e1200000-0000-4000-8000-000000000002','e1200000-0000-4000-8000-000000000003'
);
insert into madzone.game_author_cities(city_slug,player_id,remaining_games,expires_at) values
  ('notice-test','e1200000-0000-4000-8000-000000000003',0,null),
  ('notice-other','e1200000-0000-4000-8000-000000000003',1,now()-interval '1 minute');

set local role authenticated;
do $$
declare
  owner_session text := '{"sub":"e1200000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2","session_id":"e1200000-0000-4000-8000-000000000021"}';
  city_session text := '{"sub":"e1200000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2","session_id":"e1200000-0000-4000-8000-000000000022"}';
  author_session text := '{"sub":"e1200000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal1"}';
  player_session text := '{"sub":"e1200000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal1"}';
  point uuid := gen_random_uuid();
  other_point uuid := gen_random_uuid();
  card jsonb := '{"city":"notice-test","region":"Область","title":"Музей","lat":56,"lng":72,"address":"","url":"https://2gis.ru/geo/72,56","size":"small","floors":null,"bunker":false,"description":"Вход со двора"}';
  other_card jsonb := card || '{"city":"notice-other"}';
  edited jsonb := card || '{"floors":2,"bunker":true}';
  invalid jsonb;
  result jsonb;
  catalog jsonb;
  version text;
begin
  assert not has_function_privilege('anon','public.location_catalog(text)','execute');
  assert not has_function_privilege('anon','public.change_location(text,uuid,integer,jsonb)','execute');
  assert not has_table_privilege('authenticated','madzone.locations','select,update,insert,delete');
  assert not has_table_privilege('authenticated','madzone.location_history','select');

  perform set_config('request.jwt.claims',player_session,true);
  begin perform public.location_catalog(); raise exception 'player read'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims',replace(city_session,'aal2','aal1'),true);
  begin perform public.location_catalog(); raise exception 'missing MFA'; exception when insufficient_privilege then null; end;
  begin perform public.change_location('save',point,0,card); raise exception 'missing MFA'; exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claims',author_session,true);
  catalog := public.location_catalog();
  assert jsonb_array_length(catalog->'cities') = 1 and catalog#>>'{cities,0,slug}' = 'notice-test';
  assert catalog#>>'{cities,0,canManage}' = 'false';
  version := catalog->>'version';
  assert public.location_catalog(version) = jsonb_build_object('version',version);
  begin perform public.change_location('save',point,0,card); raise exception 'author wrote'; exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claims',owner_session,true);
  assert public.location_catalog()->'cities' @> '[{"slug":"notice-test","canManage":true},{"slug":"notice-other","canManage":true}]';
  perform public.change_location('save',other_point,0,other_card);
  perform set_config('request.jwt.claims',author_session,true);
  assert public.location_catalog(version) = jsonb_build_object('version',version), 'foreign change affected version';
  perform set_config('request.jwt.claims',city_session,true);
  catalog := public.location_catalog(version);
  assert jsonb_array_length(catalog->'cities') = 1 and catalog#>>'{cities,0,canManage}' = 'true';
  assert not (catalog->'locations' @> jsonb_build_array(jsonb_build_object('id',other_point)));
  begin perform public.change_location('save',other_point,1,other_card); raise exception 'foreign write'; exception when insufficient_privilege then null; end;
  begin perform public.change_location('archive',other_point,1,null); raise exception 'foreign archive'; exception when insufficient_privilege then null; end;
  begin perform public.change_location('save',other_point,1,card); raise exception 'city changed'; exception when raise_exception then assert sqlerrm = 'location_conflict'; end;

  for invalid in select value from jsonb_array_elements('[
    {"lat":90.1},{"lng":-181},{"lat":"56"},{"size":"huge"},{"region":""},{"title":" "},
    {"floors":1.5},{"floors":201},{"bunker":"true"},{"url":"javascript:test"},{"url":"https://login@example.test"},{"revision":7}
  ]'::jsonb) union all select jsonb_build_object('title',repeat('x',101))
    union all select jsonb_build_object('address',repeat('x',221)) loop
    begin perform public.change_location('save',point,0,card || invalid); raise exception 'accepted %',invalid;
    exception when invalid_parameter_value then null; end;
  end loop;
  result := public.change_location('save',point,0,card);
  assert result->'location' @> (card || jsonb_build_object('id',point,'revision',1));
  assert public.change_location('save',point,0,card) = result;
  perform set_config('request.jwt.claims',author_session,true);
  catalog := public.location_catalog(version);
  assert catalog->'locations' @> jsonb_build_array(result->'location');
  assert not (catalog->'locations' @> jsonb_build_array(jsonb_build_object('id',other_point)));
  version := catalog->>'version';
  begin perform public.change_location('archive',point,1,null); raise exception 'author archived'; exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claims',city_session,true);
  result := public.change_location('save',point,1,edited);
  assert result#>>'{location,revision}' = '2' and public.change_location('save',point,1,edited) = result;
  begin perform public.change_location('save',point,1,card); raise exception 'stale edit'; exception when raise_exception then assert sqlerrm = 'location_conflict'; end;
  begin perform public.change_location('archive',point,1,null); raise exception 'stale archive'; exception when raise_exception then assert sqlerrm = 'location_conflict'; end;
  perform set_config('request.jwt.claims',author_session,true);
  catalog := public.location_catalog(version);
  assert catalog->'locations' @> jsonb_build_array(result->'location');
  version := catalog->>'version';
  perform set_config('request.jwt.claims',city_session,true);
  result := public.change_location('archive',point,2,null);
  assert result = jsonb_build_object('archived',point) and public.change_location('archive',point,2,null) = result;
  begin perform public.change_location('save',point,3,edited); raise exception 'resurrected'; exception when raise_exception then assert sqlerrm = 'location_conflict'; end;
  perform set_config('request.jwt.claims',author_session,true);
  catalog := public.location_catalog(version);
  assert catalog ? 'locations' and not (catalog->'locations' @> jsonb_build_array(jsonb_build_object('id',point)));

  reset role;
  assert (select count(*) = 3 from madzone.location_history where location_id=point);
  update madzone.game_author_cities set expires_at=now()-interval '1 minute' where player_id=auth.uid();
  set local role authenticated;
  begin perform public.location_catalog(catalog->>'version'); raise exception 'expired author'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims',city_session,true);
  reset role;
  delete from madzone.city_admins where player_id=auth.uid();
  set local role authenticated;
  begin perform public.location_catalog(); raise exception 'revoked admin'; exception when insufficient_privilege then null; end;
  begin perform public.change_location('save',gen_random_uuid(),0,card); raise exception 'revoked admin'; exception when insufficient_privilege then null; end;
end $$;
rollback;
