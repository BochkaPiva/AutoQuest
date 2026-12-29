-- Replay a ranked prequel from first finds to a withdrawn stage and protocol.
begin;
do $$
declare
  run uuid := 'd1150000-0000-4000-8000-000000000303';
  crew uuid := 'd1150000-0000-4000-8000-000000000302';
  player uuid := 'd1150000-0000-4000-8000-000000000301';
  guest uuid := 'd1150000-0000-4000-8000-000000000201';
  card jsonb;
begin
  assert not has_table_privilege('authenticated','madzone.player_activity','select');
  assert not has_table_privilege('anon','madzone.player_activity','select');
  perform set_config('request.jwt.claims', jsonb_build_object('sub',player)::text,true);
  delete from madzone.game_result_teams where game_id=run;
  delete from madzone.game_result_snapshots where game_id=run;
  update madzone.games set published=true,game_kind='prequel',starts_at=now()-interval '10 minutes' where id=run;
  update madzone.game_routes set manual_start=false where game_id=run;
  update madzone.room_riddle_solves set player_id=player where game_id=run;
  card := public.player_card();
  assert card->'experience' @> '{"xp":60,"level":1}';
  assert card->'progression' @> '{"codes":3,"riddles":1,"finishes":0,"podiums":0,"wins":0}';
  assert card#>>'{history,0,outcome}'='playing';
  assert public.player_stats() @> '{"games":1,"codes":2,"bonuses":1}';
  assert (select xp from madzone.player_lifetime_progress(guest))=0;
  assert public.season_player_ranking('omsk','2025-12-01')->'standings'='[]';

  insert into madzone.game_removed_stages values(run,1,'Stage closed for all');
  insert into madzone.room_progress(game_id,team_id,stage_position,stage_started_at,finished_at)
    values (run,crew,1,now()-interval '8 minutes',now());
  set local role authenticated;
  card := public.player_card();
  assert card->'experience' @> '{"xp":110}';
  assert card->'progression' @> '{"codes":3,"riddles":1,"finishes":1,"podiums":0,"wins":0}';
  assert card#>'{history,0}' @> '{"xp":110,"codes":3,"riddles":1,"outcome":"finished"}';
  assert public.player_card()->'experience'=card->'experience';
  assert public.team_player_workspace()->'members'->player::text='110';
  perform set_config('request.jwt.claims',jsonb_build_object('sub',guest)::text,true);
  assert public.player_card()->'experience' @> '{"xp":50}';
  assert not (public.player_card('rating_player_qa')#>'{history,0}' ?| array['xp','codes','riddles']);
  reset role;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',player)::text,true);

  insert into madzone.game_result_snapshots(game_id,city_slug,title,started_at,season_start,ranked,version,confirmed_at)
    select id,city_slug,title,starts_at,'2025-12-01',true,1,now() from madzone.games where id=run;
  insert into madzone.game_result_teams(game_id,team_id,team_name,place,elapsed_seconds,points)
    values (run,crew,'Crew',1,600,10);
  assert public.player_card()->'experience' @> '{"xp":110}';
  assert public.player_card()->'progression' @> '{"finishes":1,"podiums":1,"wins":1}';
  assert public.season_player_ranking('omsk','2025-12-01')->'standings'='[]';
  insert into madzone.game_disqualifications values(run,crew,'Disqualified');
  assert public.player_card()->'experience' @> '{"xp":0}';
  delete from madzone.game_disqualifications where game_id=run;
  update madzone.games set published=false,moderated_at=now() where id=run;
  assert public.player_card() @> '{"experience":{"xp":0},"history":[],"codes":0,"wins":0}';
end;
$$;
rollback;
