-- Read the current confirmed protocol, including old games. Reopening or
-- correcting a result therefore needs no separate grant/revoke operation.
-- Extend the XP view so class and bonus counts share the same exclusions.
create or replace view madzone.player_game_contributions as
select s.player_id, r.game_id, r.city_slug, r.season_start, r.ranked,
  coalesce(t.place, 0) as place, codes.total as codes, riddles.total as riddles,
  s.team_id, s.is_guest, codes.e_codes, codes.classes, codes.bonuses
from madzone.game_result_snapshots r
join madzone.games g on g.id = r.game_id and g.moderated_at is null
join madzone.game_starters s on s.game_id = r.game_id
left join madzone.game_result_teams t on t.game_id = r.game_id and t.team_id = s.team_id
cross join lateral (
  select count(*) as total, count(*) filter (where class = 'E') as e_codes,
    count(distinct class) filter (where class in ('A','B','G','E','N','ABG')) as classes,
    count(*) filter (where is_bonus) as bonuses
  from (
    -- Use the class shown by the dispatcher. Hidden legacy codes count as N.
    select case when c.camouflaged then 'N' else c.difficulty end as class, c.is_bonus
    from madzone.room_finds f
    join madzone.game_codes c on c.game_id = f.game_id and c.code = f.code
    where f.game_id = r.game_id and f.team_id = s.team_id and f.player_id = s.player_id
      and not exists (select 1 from madzone.game_removed_stages m
        where m.game_id = c.game_id and m.stage_position = c.stage_position)
  ) credited
) codes
cross join lateral (
  select count(*) as total from madzone.room_riddle_solves a
  where a.game_id = r.game_id and a.team_id = s.team_id and a.player_id = s.player_id
    and not exists (select 1 from madzone.game_removed_stages m
      where m.game_id = a.game_id and m.stage_position = a.stage_position)
) riddles
where not exists (select 1 from madzone.game_disqualifications d
  where d.game_id = s.game_id and d.team_id = s.team_id);

create or replace function madzone.player_medal_progress(p_player uuid) returns jsonb
language sql stable strict set search_path = '' as $$
  select jsonb_build_object(
    'participations', count(*) filter (where r.codes > 0 or r.riddles > 0 or exists (
      select 1 from madzone.game_stage_actions a
      where a.game_id = r.game_id and a.team_id = r.team_id and a.actor_id = p_player
        and a.kind in ('complete', 'surrender')
        and not exists (select 1 from madzone.game_removed_stages m
          where m.game_id = a.game_id and m.stage_position = a.stage_position)
    )),
    'eCodes', coalesce(sum(r.e_codes), 0),
    'eGames', count(*) filter (where r.e_codes > 0),
    'maxClasses', coalesce(max(r.classes), 0),
    'maxECodes', coalesce(max(r.e_codes), 0),
    'maxBonusCodes', coalesce(max(r.bonuses), 0),
    'finishCities', count(distinct r.city_slug) filter (where r.place > 0),
    'guestFinishes', count(*) filter (where r.place > 0 and r.is_guest),
    'cleanFinishes', count(*) filter (where r.place > 0
      and not exists (select 1 from madzone.game_stage_actions a
        where a.game_id = r.game_id and a.team_id = r.team_id and a.kind in ('skip_code', 'surrender'))
      and not exists (select 1 from madzone.game_stage_relief relief
        where relief.game_id = r.game_id and relief.team_id = r.team_id)
      and not exists (select 1 from madzone.game_audit_events e
        where e.game_id = r.game_id and e.team_id = r.team_id and e.kind = 'incident_skip')),
    'pairedFinishes', count(*) filter (where r.place > 0 and (r.codes > 0 or r.riddles > 0) and exists (
      select 1 from madzone.player_game_contributions other
      where other.game_id = r.game_id and other.team_id = r.team_id and other.player_id <> p_player
        and ((r.codes > 0 and other.riddles > 0) or (r.riddles > 0 and other.codes > 0))
    ))
  ) from madzone.player_game_contributions r where r.player_id = p_player;
$$;

create or replace function madzone.team_title_progress(p_team uuid, p_title text) returns jsonb
language sql stable set search_path = '' as $$
  with lifetime as materialized (
    select madzone.team_official_finishes(p_team) as finishes
  ), results as not materialized (
    select r.city_slug, r.season_start, t.team_id, t.points
    from madzone.game_result_snapshots r
    join madzone.game_result_teams t on t.game_id = r.game_id
    join madzone.games g on g.id = r.game_id and g.moderated_at is null
    where r.ranked and not exists (select 1 from madzone.game_disqualifications d
      where d.game_id = r.game_id and d.team_id = t.team_id)
  ), eligible as (
    select r.city_slug, r.season_start, c.name
    from results r join madzone.cities c on c.slug = r.city_slug
    where r.team_id = p_team
      and r.season_start + interval '3 months' <= (statement_timestamp() at time zone c.time_zone)
    group by r.city_slug, r.season_start, c.name having count(*) >= 3
  ), standings as (
    -- Rank every team, even competitors that are themselves short of three finishes.
    select e.name, e.season_start, r.team_id,
      rank() over (partition by e.city_slug, e.season_start order by sum(r.points) desc) as place
    from eligible e join results r on r.city_slug = e.city_slug and r.season_start = e.season_start
    group by e.city_slug, e.name, e.season_start, r.team_id
  )
  select jsonb_build_object(
    'finishes', finishes,
    'title', case when madzone.team_title_requirement(p_title) <= finishes then p_title end,
    'seasonTitles', coalesce((
      select jsonb_agg(jsonb_build_object('city', name, 'startsOn', season_start, 'place', place)
        order by season_start desc, place, name)
      from standings where team_id = p_team and place <= 3
    ), '[]'::jsonb)
  ) from lifetime;
$$;

revoke all on function madzone.player_medal_progress(uuid), madzone.team_title_progress(uuid,text)
  from public, anon, authenticated;

create or replace function madzone.team_profile() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', t.id, 'motto', t.motto, 'hasPicture', t.picture is not null,
    'cover', t.cover_key, 'canManage', t.captain_id = m.user_id or m.is_deputy,
    'deputies', coalesce((select jsonb_agg(d.user_id) from madzone.team_members d
      where d.team_id = t.id and d.is_deputy), '[]'::jsonb))
    || madzone.team_title_progress(t.id, t.title_key)
  from madzone.teams t join madzone.team_members m on m.team_id = t.id
  where m.user_id = (select auth.uid());
$$;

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
      select count(*) as games, count(*) filter (where won) as wins from runs
    )
    select jsonb_build_object(
      'nickname', p.nickname, 'name', case when p.own or p.show_name then p.display_name end,
      'showName', case when p.own then coalesce(p.show_name, false) end,
      'city', p.city, 'avatarVersion', p.avatar_version, 'own', p.own,
      'games', summary.games, 'wins', summary.wins, 'codes', progress.codes,
      'experience', jsonb_build_object('level', current_level.level) ||
        case when p.own then jsonb_build_object(
          'xp', progress.xp,
          'levelStartXp', madzone.player_level_threshold(current_level.level),
          'nextLevelXp', case when current_level.level < 30 then madzone.player_level_threshold(current_level.level + 1) end
        ) else '{}'::jsonb end,
      'progression', case when p.own then (to_jsonb(progress) - 'xp') || madzone.player_medal_progress(p.id) end,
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
        || case when p.own then madzone.team_title_progress(t.id, t.title_key) else '{}'::jsonb end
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
    from subject p cross join summary
    cross join lateral madzone.player_lifetime_progress(p.id) progress
    cross join lateral (
      select max(l.level) as level from generate_series(1, 30) l(level)
      where madzone.player_level_threshold(l.level) <= progress.xp
    ) current_level
  );
end;
$$;
