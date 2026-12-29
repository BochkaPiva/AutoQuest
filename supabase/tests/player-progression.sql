-- Uses the synthetic ranked result in onboarding-fixture.sql.
begin;

do $$
declare
  rated_game uuid := 'd1150000-0000-4000-8000-000000000303';
  rated_crew uuid := 'd1150000-0000-4000-8000-000000000302';
  player uuid := 'd1150000-0000-4000-8000-000000000301';
  guest uuid := 'd1150000-0000-4000-8000-000000000201';
  board jsonb;
begin
  assert not has_function_privilege('anon','public.season_player_ranking(text,date)','execute');
  assert not has_function_privilege('anon','public.team_player_workspace()','execute');
  assert not has_function_privilege('anon','public.invite_game_guest(uuid,text)','execute');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',player)::text,true);
  board := public.season_player_ranking('omsk','2025-12-01');
  assert board->'own' @> '{"place":1,"codes":3,"riddles":0,"points":3}';
  assert board->'standings' @> '[{"place":1,"codes":0,"riddles":1,"points":3}]';
  assert public.season_player_ranking('novosibirsk','2025-12-01')->'standings' = '[]';
  assert public.player_card()->'experience' @> '{"xp":80,"level":1,"nextLevelXp":150}';
  assert public.team_player_workspace()->'members'->player::text = '80';
  assert not (public.player_card('offline_room_qa')->'experience' ? 'xp');
  assert (select xp from madzone.player_lifetime_progress(guest)) = 80;
  assert madzone.player_level_threshold(5) = 660 and madzone.player_level_threshold(30) = 8410;

  update madzone.game_result_snapshots set ranked = false where game_id = rated_game;
  assert public.season_player_ranking(null,'2025-12-01')->'standings' = '[]';
  assert (select xp from madzone.player_lifetime_progress(guest)) = 80;
  assert (select podiums from madzone.player_lifetime_progress(guest)) = 0;
  update madzone.game_result_snapshots set ranked = true where game_id = rated_game;

  insert into madzone.game_removed_stages values (rated_game, 1, 'Excluded for all crews');
  assert public.season_player_ranking(null,'2025-12-01')->'standings' = '[]';
  -- The stage is void for the season, but genuine actions remain in the player's history.
  assert (select xp from madzone.player_lifetime_progress(player)) = 80;
  delete from madzone.game_removed_stages where game_id = rated_game;

  insert into madzone.game_disqualifications values (rated_game, rated_crew, 'Does not count');
  assert public.season_player_ranking(null,'2025-12-01')->'standings' = '[]';
  assert (select xp from madzone.player_lifetime_progress(player)) = 0;
end;
$$;

rollback;
