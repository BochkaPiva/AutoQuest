create or replace function madzone.player_card(p_handle text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform madzone.require_player_profile();
  return (
    with viewer as (select auth.uid() as id),
    subject as (
      select p.id, p.nickname, p.display_name, c.name as city, s.avatar_version, s.show_name, m.team_id, p.id = v.id as own
      from viewer v join public.profiles p on (p_handle is null and p.id = v.id) or p.nickname = lower(p_handle)
      join madzone.cities c on c.slug = p.home_city
      left join madzone.player_card_settings s on s.player_id = p.id
      left join madzone.team_members m on m.user_id = p.id
      where p.nickname is not null
    ), runs as (
      select g.id, g.title, g.starts_at, c.time_zone, result.place = 1 as won,
        case when progress.finished_at is not null then 'finished' when clock.phase = 'stopped' then 'closed' else 'expired' end as outcome
      from subject p join madzone.game_starters s on s.player_id = p.id
      join madzone.games g on g.id = s.game_id and g.published
      join madzone.cities c on c.slug = g.city_slug
      join lateral madzone.game_clock(g.id, statement_timestamp()) clock on true
      left join madzone.room_progress progress on progress.game_id = s.game_id and progress.team_id = s.team_id
      left join madzone.game_result_teams result on result.game_id = s.game_id and result.team_id = s.team_id
      where clock.phase in ('stopped', 'expired') or progress.finished_at is not null
    ), summary as (
      select count(*) as games, count(*) filter (where outcome = 'finished') as finishes,
        count(*) filter (where won) as wins,
        (select count(*) from subject p join madzone.room_finds f on f.player_id = p.id) as finds
      from runs
    ), experience as (
      -- One credited code has one room_finds row. A finish counts once per
      -- approved participant, including guests, across the entire history.
      select (10 * finds + 50 * finishes) as xp, 150 as level_cost from summary
    )
    select jsonb_build_object(
      'nickname', p.nickname, 'name', case when p.own or p.show_name then p.display_name end,
      'showName', case when p.own then coalesce(p.show_name, false) end,
      'city', p.city, 'avatarVersion', p.avatar_version, 'own', p.own,
      'games', summary.games, 'wins', summary.wins, 'codes', summary.finds,
      'experience', jsonb_build_object('level', 1 + experience.xp / experience.level_cost) ||
        case when p.own then jsonb_build_object(
          'xp', experience.xp,
          'levelStartXp', (experience.xp / experience.level_cost) * experience.level_cost,
          'nextLevelXp', (1 + experience.xp / experience.level_cost) * experience.level_cost
        ) else '{}'::jsonb end,
      'team', (
        select jsonb_build_object('name', t.name, 'members', coalesce((
          select jsonb_agg(to_jsonb(recent)) from (
            select member.nickname, ms.avatar_version as "avatarVersion"
            from madzone.team_members tm join public.profiles member on member.id = tm.user_id
            left join madzone.player_card_settings ms on ms.player_id = member.id
            where tm.team_id = t.id and member.nickname is not null
            order by tm.user_id = t.captain_id desc, member.nickname limit 3
          ) recent
        ), '[]'::jsonb))
        from madzone.teams t where t.id = p.team_id
      ),
      'canInvite', not p.own and p.team_id is null and exists (
        select 1 from madzone.teams t where t.captain_id = (select id from viewer)
      ),
      'history', coalesce((select jsonb_agg(to_jsonb(recent) order by recent."startsAt" desc) from (
        select id, title, starts_at as "startsAt", time_zone as "timeZone", outcome
        from runs order by starts_at desc, id limit 10
      ) recent), '[]'::jsonb)
    )
    from subject p cross join summary cross join experience
  );
end;
$$;
