-- Personal activity is derived from the accepted event and the locked roster.
-- The official view player_game_contributions remains snapshot-only, with
-- removed stages excluded. Personal finds on a later withdrawn stage survive.
create view madzone.player_activity with (security_invoker = true) as
select s.player_id, s.team_id, s.game_id, s.is_guest, coalesce(r.city_slug,g.city_slug) as city_slug,
  coalesce(t.place,0) as place, coalesce(r.ranked,false) as ranked,
  personal.finished, codes.total as codes, riddles.total as riddles,
  codes.e_codes, codes.classes, codes.bonuses,
  (10 * codes.total + 30 * riddles.total + case when personal.finished then 50 else 0 end) as xp
from madzone.game_starters s
join madzone.games g on g.id = s.game_id and g.moderated_at is null
left join madzone.room_progress p on p.game_id = s.game_id and p.team_id = s.team_id
left join madzone.game_result_snapshots r on r.game_id = s.game_id
left join madzone.game_result_teams t on t.game_id = r.game_id and t.team_id = s.team_id
cross join lateral (
  select case when r.game_id is null then p.finished_at is not null
    else coalesce(t.place,0) > 0 end as finished
) personal
cross join lateral (
  select count(*) as total, count(*) filter (where class = 'E') as e_codes,
    count(distinct class) filter (where class in ('A','B','G','E','N','ABG')) as classes,
    count(*) filter (where is_bonus) as bonuses
  from (
    select case when c.camouflaged then 'N' else c.difficulty end as class, c.is_bonus
    from madzone.room_finds f
    join madzone.game_codes c on c.game_id = f.game_id and c.code = f.code
    where f.game_id = s.game_id and f.team_id = s.team_id and f.player_id = s.player_id
  ) credited
) codes
cross join lateral (
  select count(*) as total from madzone.room_riddle_solves a
  where a.game_id = s.game_id and a.team_id = s.team_id and a.player_id = s.player_id
) riddles
where (g.published or r.game_id is not null)
  and not exists (select 1 from madzone.game_disqualifications d
  where d.game_id = s.game_id and d.team_id = s.team_id);

revoke all on madzone.player_activity from public, anon, authenticated;

create or replace function madzone.player_lifetime_progress(p_player uuid)
returns table (xp bigint, codes bigint, riddles bigint, finishes bigint, podiums bigint, wins bigint)
language sql stable set search_path = '' as $$
  select coalesce(sum(c.xp),0)::bigint, coalesce(sum(c.codes),0)::bigint, coalesce(sum(c.riddles),0)::bigint,
    count(*) filter (where c.finished), count(*) filter (where c.ranked and c.place between 1 and 3),
    count(*) filter (where c.ranked and c.place = 1)
  from madzone.player_activity c where c.player_id = p_player;
$$;

create or replace function madzone.player_stats() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('games', count(*) filter (where a.codes > 0),
    'codes', coalesce(sum(a.codes-a.bonuses),0), 'bonuses', coalesce(sum(a.bonuses),0))
  from madzone.player_activity a where a.player_id = (select auth.uid());
$$;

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
    'classicFinishes', count(*) filter (where r.finished and d.payload->>'gameFormat' = 'classic'),
    'sprintFinishes', count(*) filter (where r.finished and d.payload->>'gameFormat' = 'sprint'),
    -- The primary key of room_finds credits exactly one finder per crew and code.
    -- Expose only a lifetime 0/1 flag, never the secret code or its location.
    'shumSignals', least(1, count(*) filter (where r.codes > 0 and exists (
      select 1 from madzone.room_finds f
      join madzone.game_codes c on c.game_id = f.game_id and c.code = f.code
      where f.game_id = r.game_id and f.team_id = r.team_id and f.player_id = p_player
        and f.code = upper(btrim(jsonb_path_query_first(d.payload,
          '$.stages[*].codes[*] ? (@.isShumSignal == true).value') #>> '{}') collate "C")
        and not exists (select 1 from madzone.game_removed_stages m
          where m.game_id = c.game_id and m.stage_position = c.stage_position)
    ))),
    'finishCities', count(distinct r.city_slug) filter (where r.finished),
    'guestFinishes', count(*) filter (where r.finished and r.is_guest),
    'cleanFinishes', count(*) filter (where r.finished
      and not exists (select 1 from madzone.game_stage_actions a
        where a.game_id = r.game_id and a.team_id = r.team_id and a.kind in ('skip_code', 'surrender'))
      and not exists (select 1 from madzone.game_stage_relief relief
        where relief.game_id = r.game_id and relief.team_id = r.team_id)
      and not exists (select 1 from madzone.game_audit_events e
        where e.game_id = r.game_id and (e.team_id = r.team_id or e.team_id is null) and e.kind = 'incident_skip')),
    'pairedFinishes', count(*) filter (where r.finished and (r.codes > 0 or r.riddles > 0) and exists (
      select 1 from madzone.player_activity other
      where other.game_id = r.game_id and other.team_id = r.team_id and other.player_id <> p_player
        and ((r.codes > 0 and other.riddles > 0) or (r.riddles > 0 and other.codes > 0))
    ))
  )
  from madzone.player_activity r
  left join madzone.game_drafts d on d.game_id = r.game_id and d.review_state = 'approved' and d.moderated_at is null
  where r.player_id = p_player;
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
      select g.id, g.title, coalesce(clock.started_at, g.starts_at) as starts_at, c.time_zone,
        case when p.own then coalesce(a.xp,0) end as xp,
        case when p.own then a.codes end as codes,
        case when p.own then a.riddles end as riddles,
        case when a.player_id is null then 'disqualified' when a.finished then 'finished'
          when clock.phase = 'stopped' then 'closed' when clock.phase = 'expired' then 'expired'
          else 'playing' end as outcome
      from subject p join madzone.game_starters s on s.player_id = p.id
      join madzone.games g on g.id = s.game_id and g.published and g.moderated_at is null
      join madzone.cities c on c.slug = g.city_slug
      join lateral madzone.game_clock(g.id, statement_timestamp()) clock on true
      left join madzone.player_activity a on a.game_id = s.game_id and a.team_id = s.team_id and a.player_id = p.id
      where clock.phase in ('stopped', 'expired') or a.finished
        or (p.own and clock.phase in ('active','paused') and a.xp > 0)
    ), summary as (
      select count(*) as games from runs
    )
    select jsonb_build_object(
      'nickname', p.nickname, 'name', case when p.own or p.show_name then p.display_name end,
      'showName', case when p.own then coalesce(p.show_name, false) end,
      'city', p.city, 'avatarVersion', p.avatar_version, 'own', p.own,
      'games', summary.games, 'wins', progress.wins, 'codes', progress.codes,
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
      'history', coalesce((select jsonb_agg(jsonb_strip_nulls(to_jsonb(recent)) order by recent."startsAt" desc, recent.id) from (
        select id, title, starts_at as "startsAt", time_zone as "timeZone", outcome, xp, codes, riddles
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
