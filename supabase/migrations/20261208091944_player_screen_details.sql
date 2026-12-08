create function madzone.team_screen_details() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('city', city.name, 'upcoming', (
    select jsonb_build_object('id', game.id, 'title', game.title, 'startsAt', game.starts_at, 'timeZone', city.time_zone)
    from madzone.games game where game.city_slug = city.slug and game.published and game.starts_at > statement_timestamp()
    order by game.starts_at, game.id limit 1
  ), 'outgoing', case when team.captain_id = viewer.id then coalesce((
    select jsonb_agg(jsonb_build_object('id', pending.id, 'nickname', pending.nickname) order by pending.created_at desc)
    from (
      select invite.id, profile.nickname, invite.created_at
      from madzone.team_invites invite join public.profiles profile on profile.id = invite.invitee_id
      where invite.team_id = team.id and invite.status = 'pending'
      order by invite.created_at desc limit 50
    ) pending
  ), '[]'::jsonb) else '[]'::jsonb end)
  from public.profiles viewer
  join madzone.team_members member on member.user_id = viewer.id
  join madzone.teams team on team.id = member.team_id
  left join madzone.cities city on city.slug = coalesce(team.city_slug, viewer.home_city)
  where viewer.id = (select auth.uid());
$$;

create function madzone.game_announcement_details(p_game uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('duration', route.duration_minutes,
    'stages', (select count(*) from madzone.game_stages stage where stage.game_id = game.id))
  from madzone.games game
  join madzone.game_routes route on route.game_id = game.id
  where game.id = p_game and game.published and (select auth.uid()) is not null;
$$;

create function public.team_screen_details() returns jsonb language sql stable set search_path = ''
as $$ select madzone.team_screen_details(); $$;
create function public.game_announcement_details(game uuid) returns jsonb language sql stable set search_path = ''
as $$ select madzone.game_announcement_details(game); $$;

revoke all on function madzone.team_screen_details(), public.team_screen_details(),
  madzone.game_announcement_details(uuid), public.game_announcement_details(uuid) from public, anon;
grant execute on function madzone.team_screen_details(), public.team_screen_details(),
  madzone.game_announcement_details(uuid), public.game_announcement_details(uuid) to authenticated;
