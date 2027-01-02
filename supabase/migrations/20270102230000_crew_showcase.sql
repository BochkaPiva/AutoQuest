-- Only the manager's selection is stored. Reopening a result also removes its
-- contribution to experience, records and medal eligibility on the next read.
create table madzone.crew_displays (
  team_id uuid primary key references madzone.teams(id) on delete cascade,
  pins text[] not null check (cardinality(pins) <= 3),
  revision integer not null default 1
);
alter table madzone.crew_displays enable row level security;
revoke all on madzone.crew_displays from public, anon, authenticated;
create index if not exists crew_result_history on madzone.game_result_teams(team_id, game_id);

create function madzone.crew_record(p_team uuid) returns jsonb
language sql stable strict set search_path = '' as $body$
  with finishes as (
    select r.place, r.points, s.ranked, s.started_at, s.game_id
    from madzone.game_result_teams r
    join madzone.game_result_snapshots s on s.game_id = r.game_id
    join madzone.games g on g.id = r.game_id and g.moderated_at is null
    where r.team_id = p_team and not exists (
      select 1 from madzone.game_disqualifications d
      where d.game_id = r.game_id and d.team_id = r.team_id
    )
  )
  select jsonb_build_object(
    'games', count(*), 'wins', count(*) filter (where place = 1),
    'podiums', count(*) filter (where place <= 3), 'best', min(place),
    'mean', round(avg(place), 2), 'ranked', count(*) filter (where ranked),
    'points', coalesce(sum(points) filter (where ranked), 0),
    'recent', array(select place from finishes order by started_at desc, game_id limit 5),
    'pins', (select pins from madzone.crew_displays where team_id = p_team),
    'revision', coalesce((select revision from madzone.crew_displays where team_id = p_team), 0)
  ) from finishes;
$body$;
revoke all on function madzone.crew_record(uuid) from public, anon, authenticated;

-- Without an id the private team screen already has identity and membership.
-- For another crew expose the same handles and portraits as in public player cards.
create function madzone.crew_showcase(p_team uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $body$
begin
  perform madzone.require_player_profile();
  if p_team is null then
    return (select jsonb_build_object('id', team_id, 'record', madzone.crew_record(team_id))
      from madzone.team_members where user_id = auth.uid());
  end if;
  return (
    select jsonb_build_object('id', t.id, 'name', t.name, 'hasPicture', t.picture is not null,
      'city', c.name, 'motto', t.motto, 'accent', t.profile_accent, 'cover', t.cover_key,
      'record', madzone.crew_record(t.id),
      'members', coalesce((select jsonb_agg(jsonb_build_object(
        'nickname', p.nickname, 'avatarVersion', a.avatar_version,
        'isCaptain', m.user_id = t.captain_id, 'deputy', m.is_deputy
      ) order by (m.user_id = t.captain_id) desc, m.is_deputy desc, p.nickname)
      from madzone.team_members m join public.profiles p on p.id = m.user_id
      left join madzone.player_card_settings a on a.player_id = m.user_id where m.team_id = t.id), '[]'::jsonb)
    ) || madzone.team_title_progress(t.id, t.title_key)
    from madzone.teams t left join madzone.cities c on c.slug = t.city_slug where t.id = p_team
  );
end;
$body$;

create function madzone.game_crew_list(p_game uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $body$
begin
  perform madzone.require_player_profile();
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', t.id, 'name', t.name, 'hasPicture', t.picture is not null,
      'record', madzone.crew_record(t.id) - 'revision' - 'recent',
      'starters', (select jsonb_agg(jsonb_build_object(
        'nickname', p.nickname, 'avatarVersion', a.avatar_version, 'guest', s.is_guest
      ) order by s.is_guest, p.nickname)
      from madzone.game_starters s left join public.profiles p on p.id = s.player_id
      left join madzone.player_card_settings a on a.player_id = s.player_id
      where s.game_id = e.game_id and s.team_id = e.team_id)
    ) order by e.locked_at, t.id), '[]'::jsonb)
    from madzone.game_entries e join madzone.games g on g.id = e.game_id
    join madzone.teams t on t.id = e.team_id
    where e.game_id = p_game and g.published and g.moderated_at is null and e.locked_at is not null
      and exists (select 1 from madzone.game_starters s where s.game_id = e.game_id and s.team_id = e.team_id)
  );
end;
$body$;

create function madzone.save_crew_display(p_team uuid, p_pins text[], p_revision integer) returns integer
language plpgsql security definer set search_path = '' as $body$
declare current_display madzone.crew_displays; stats jsonb; next_revision integer;
begin
  perform madzone.require_player_profile();
  -- This locks the team and rechecks the captain/deputy role under that lock.
  if madzone.captain_game_team() is distinct from p_team then raise exception 'not_captain'; end if;
  stats := madzone.crew_record(p_team);
  if p_pins is null or cardinality(p_pins) > 3 or coalesce(array_ndims(p_pins), 1) <> 1
    or cardinality(p_pins) <> (select count(distinct k) from unnest(p_pins) k)
    or exists (select 1 from unnest(p_pins) k where k not in ('games','wins','podiums','points')
      or coalesce((stats->>k)::int, 0) < 1)
  then raise exception 'invalid_medal'; end if;
  select * into current_display from madzone.crew_displays where team_id = p_team;
  if current_display.pins = p_pins then return current_display.revision; end if;
  if coalesce(current_display.revision, 0) is distinct from p_revision then raise exception 'stale_display'; end if;
  insert into madzone.crew_displays as d (team_id, pins) values (p_team, p_pins)
    on conflict (team_id) do update set pins = excluded.pins, revision = d.revision + 1
    returning revision into next_revision;
  return next_revision;
end;
$body$;

create function public.crew_showcase(team uuid default null) returns jsonb
language sql stable security invoker set search_path = '' as $body$ select madzone.crew_showcase(team); $body$;
create function public.game_crew_list(game uuid) returns jsonb
language sql stable security invoker set search_path = '' as $body$ select madzone.game_crew_list(game); $body$;
create function public.save_crew_display(team uuid, pins text[], revision integer) returns integer
language sql security invoker set search_path = '' as $body$ select madzone.save_crew_display(team,pins,revision); $body$;

revoke all on function madzone.crew_showcase(uuid), public.crew_showcase(uuid),
  madzone.game_crew_list(uuid), public.game_crew_list(uuid),
  madzone.save_crew_display(uuid,text[],integer), public.save_crew_display(uuid,text[],integer)
  from public, anon, authenticated;
grant execute on function madzone.crew_showcase(uuid), public.crew_showcase(uuid),
  madzone.game_crew_list(uuid), public.game_crew_list(uuid),
  madzone.save_crew_display(uuid,text[],integer), public.save_crew_display(uuid,text[],integer)
  to authenticated;

-- Batch read for lists. Return only the portrait version and cosmetics which
-- remain eligible on the public profile. Never include a player's private stats.
create function madzone.player_previews(p_handles text[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $body$
begin
  perform madzone.require_player_profile();
  if cardinality(p_handles) > 100 then raise exception 'too_many_players'; end if;
  return (
    select coalesce(jsonb_object_agg(p.nickname, jsonb_build_object(
      'avatarVersion', a.avatar_version,
      'look', case when l.player_id is not null then madzone.visible_look(l, (
        select (to_jsonb(progress) - 'xp') || madzone.player_medal_progress(p.id)
        from madzone.player_lifetime_progress(p.id) progress
      )) end
    )), '{}'::jsonb)
    from public.profiles p join madzone.cities c on c.slug = p.home_city
    left join madzone.player_card_settings a on a.player_id = p.id
    left join madzone.player_looks l on l.player_id = p.id
    where p.nickname = any(p_handles)
  );
end;
$body$;
create function public.player_previews(handles text[]) returns jsonb
language sql stable security invoker set search_path = '' as $body$ select madzone.player_previews(handles); $body$;
revoke all on function madzone.player_previews(text[]), public.player_previews(text[]) from public, anon, authenticated;
grant execute on function madzone.player_previews(text[]), public.player_previews(text[]) to authenticated;
notify pgrst, 'reload schema';
