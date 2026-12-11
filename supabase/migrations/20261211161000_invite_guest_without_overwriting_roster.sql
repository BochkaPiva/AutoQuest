create function public.invite_game_guest(game uuid, nickname text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  crew uuid;
  event madzone.games;
  target uuid;
  entry_locked_at timestamptz;
begin
  perform madzone.require_player_profile();
  crew := madzone.captain_game_team();
  event := madzone.lock_registration_game(game);
  if event.moderated_at is not null or event.registration_closes_at <= clock_timestamp() then
    raise exception 'registration_closed';
  end if;
  select p.id into target from public.profiles p where p.nickname = lower(btrim($2)) and p.home_city is not null;
  if target is null or exists (select 1 from madzone.team_members m where m.team_id = crew and m.user_id = target) then
    raise exception 'invalid_guests';
  end if;
  insert into madzone.game_entries (game_id, team_id) values (game, crew) on conflict do nothing;
  select e.locked_at into entry_locked_at from madzone.game_entries e
    where e.game_id = game and e.team_id = crew for update;
  if entry_locked_at is not null then raise exception 'roster_locked'; end if;
  if exists (select 1 from madzone.game_starters s where s.game_id = game and s.player_id = target) then
    raise exception 'player_already_registered';
  end if;
  if exists (select 1 from madzone.game_roster r where r.game_id = game and r.team_id = crew and r.player_id = target) then
    return;
  end if;
  if (select count(*) from madzone.game_roster r where r.game_id = game and r.team_id = crew) >= event.max_players then
    raise exception 'invalid_roster_size';
  end if;
  insert into madzone.game_roster (game_id, team_id, player_id, guest_status) values (game, crew, target, 'pending');
end;
$$;

revoke all on function public.invite_game_guest(uuid, text) from public, anon, authenticated;
grant execute on function public.invite_game_guest(uuid, text) to authenticated;
