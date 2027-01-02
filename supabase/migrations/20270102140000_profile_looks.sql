-- Only the owner's explicitly selected items may leave their collection.
create table madzone.player_looks (
  player_id uuid primary key references public.profiles(id) on delete cascade,
  accent text not null,
  backdrop text not null,
  pins text[] not null default '{}',
  revision integer not null default 1
);
alter table madzone.player_looks enable row level security;
revoke all on madzone.player_looks from public, anon, authenticated;
alter table madzone.teams add column profile_accent text not null default 'lime'
  check (profile_accent in ('lime','ice','iris','rose','amber'));

-- Requirements mirror playerMedals in src/lib/player-rewards.ts. Unknown or
-- not-yet-tracked events fail closed, including after results are corrected.
create function madzone.allowed_profile_medal(p_id text, p_stats jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(case p_id
    when 'first-trace' then (p_stats->>'codes')::bigint >= 1
    when 'on-air' then (p_stats->>'riddles')::bigint >= 1
    when 'finish' then (p_stats->>'finishes')::bigint >= 1
    when 'ten-routes' then (p_stats->>'finishes')::bigint >= 10
    when 'podium' then (p_stats->>'podiums')::bigint >= 1
    when 'first-place' then (p_stats->>'wins')::bigint >= 1
    when 'hot-trail' then (p_stats->>'codes')::bigint >= 25
    when 'hundred' then (p_stats->>'codes')::bigint >= 100
    when 'code-archive' then (p_stats->>'codes')::bigint >= 250
    when 'city-index' then (p_stats->>'codes')::bigint >= 500
    when 'city-decoded' then (p_stats->>'codes')::bigint >= 1000
    when 'second-wind' then (p_stats->>'participations')::bigint >= 3
    when 'city-duty' then (p_stats->>'participations')::bigint >= 10
    when 'night-shift' then (p_stats->>'participations')::bigint >= 25
    when 'route-log' then (p_stats->>'participations')::bigint >= 50
    when 'drive-archive' then (p_stats->>'participations')::bigint >= 100
    when 'noise-cleared' then (p_stats->>'riddles')::bigint >= 5
    when 'signal-caught' then (p_stats->>'riddles')::bigint >= 15
    when 'between-lines' then (p_stats->>'riddles')::bigint >= 40
    when 'frequency-analysis' then (p_stats->>'riddles')::bigint >= 80
    when 'clear-air' then (p_stats->>'riddles')::bigint >= 150
    when 'rare-find' then (p_stats->>'eCodes')::bigint >= 3 and (p_stats->>'eGames')::bigint >= 2
    when 'clicked' then (p_stats->>'eCodes')::bigint >= 10 and (p_stats->>'eGames')::bigint >= 4
    when 'field-expert' then (p_stats->>'eCodes')::bigint >= 25 and (p_stats->>'eGames')::bigint >= 8
    when 'precision-work' then (p_stats->>'eCodes')::bigint >= 60 and (p_stats->>'eGames')::bigint >= 15
    when 'class-e-master' then (p_stats->>'eCodes')::bigint >= 120 and (p_stats->>'eGames')::bigint >= 30
    when 'spectrum' then (p_stats->>'maxClasses')::bigint >= 4
    when 'three-e' then (p_stats->>'maxECodes')::bigint >= 3
    when 'clean-route' then (p_stats->>'cleanFinishes')::bigint >= 1
    when 'two-frequencies' then (p_stats->>'pairedFinishes')::bigint >= 1
    when 'guest-air' then (p_stats->>'guestFinishes')::bigint >= 1
    when 'three-cities' then (p_stats->>'finishCities')::bigint >= 3
    when 'extra-signal' then (p_stats->>'maxBonusCodes')::bigint >= 3
    when 'shum-signal' then (p_stats->>'shumSignals')::bigint >= 1
    when 'on-route' then (p_stats->>'classicFinishes')::bigint >= 1
    when 'know-road' then (p_stats->>'classicFinishes')::bigint >= 10
    when 'short-drive' then (p_stats->>'sprintFinishes')::bigint >= 1
    when 'short-wave' then (p_stats->>'sprintFinishes')::bigint >= 10
    else false end, false);
$$;

create function madzone.visible_look(p_look madzone.player_looks, p_stats jsonb) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'accent', case
      when p_look.accent = 'pearl' and (p_stats->>'cleanFinishes')::int >= 1 then 'pearl'
      when p_look.accent in ('ice','iris','rose','amber') and (p_stats->>'finishes')::int >= 1 then p_look.accent
      else 'lime' end,
    'backdrop', case
      when p_look.backdrop = 'radio' and (p_stats->>'riddles')::int >= 1 then 'radio'
      when p_look.backdrop = 'track' and (p_stats->>'codes')::int >= 1 then 'track'
      when p_look.backdrop = 'city' then 'city'
      else 'plain' end,
    'pins', array(select id from unnest(p_look.pins) with ordinality pin(id, pos)
      where madzone.allowed_profile_medal(id, p_stats) order by pos)
  );
$$;

create function madzone.styled_player_card(p_handle text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  card jsonb;
  look madzone.player_looks;
  stats jsonb;
begin
  perform madzone.require_player_profile();
  card := madzone.player_card(p_handle);
  if card is null then return null; end if;
  -- Keep the same ordered set of games as the existing visibility rules.
  if jsonb_array_length(card->'history') > 0 then
    card := jsonb_set(card,'{history}',(
      select jsonb_agg(case when g.cover_path is null then item
        else item || jsonb_build_object('coverPath',g.cover_path) end order by position)
      from jsonb_array_elements(card->'history') with ordinality h(item,position)
      left join madzone.games g on g.id=(item->>'id')::uuid and g.published and g.moderated_at is null
    ));
  end if;
  select l.* into look from madzone.player_looks l join public.profiles p on p.id = l.player_id
    where p.nickname = (card->>'nickname');
  if not found then return card; end if;
  if look.player_id = auth.uid() then
    stats := card->'progression';
    card := card || jsonb_build_object('lookRevision', look.revision);
  else
    select (to_jsonb(p) - 'xp') || madzone.player_medal_progress(look.player_id)
      into stats from madzone.player_lifetime_progress(look.player_id) p;
  end if;
  return card || jsonb_build_object('look', madzone.visible_look(look, stats));
end;
$$;

create or replace function public.player_card(p_handle text default null) returns jsonb
language sql stable security invoker set search_path = '' as $$ select madzone.styled_player_card(p_handle); $$;

create function madzone.save_player_look(p_accent text, p_backdrop text, p_pins text[], p_revision integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  candidate madzone.player_looks;
  current_look madzone.player_looks;
  stats jsonb;
begin
  perform madzone.require_player_profile();
  if p_accent is null or p_backdrop is null or p_pins is null or cardinality(p_pins)>3
    or cardinality(p_pins) <> (select count(distinct id) from unnest(p_pins) id)
    or coalesce(array_ndims(p_pins),1) <> 1 then
    raise exception 'invalid_look' using errcode = '22023';
  end if;
  candidate.player_id := auth.uid();
  candidate.accent := p_accent;
  candidate.backdrop := p_backdrop;
  candidate.pins := p_pins;
  select (to_jsonb(p) - 'xp') || madzone.player_medal_progress(candidate.player_id)
    into stats from madzone.player_lifetime_progress(candidate.player_id) p;
  if madzone.visible_look(candidate, stats) <> jsonb_build_object('accent',p_accent,'backdrop',p_backdrop,'pins',p_pins)
    then raise exception 'look_locked' using errcode = '42501'; end if;
  perform 1 from public.profiles where id = candidate.player_id for update;
  select * into current_look from madzone.player_looks where player_id = candidate.player_id;
  if current_look.accent = p_accent and current_look.backdrop = p_backdrop and current_look.pins = p_pins
    then return current_look.revision; end if;
  if p_revision is distinct from coalesce(current_look.revision,0)
    then raise exception 'look_changed' using errcode = '40001'; end if;
  insert into madzone.player_looks(player_id,accent,backdrop,pins,revision)
    values (candidate.player_id,p_accent,p_backdrop,p_pins,p_revision+1)
    on conflict(player_id) do update set accent=excluded.accent,backdrop=excluded.backdrop,
      pins=excluded.pins, revision=excluded.revision;
  return p_revision+1;
end;
$$;
create function public.save_player_look(p_accent text, p_backdrop text, p_pins text[], p_revision integer)
returns integer language sql security invoker set search_path = ''
as $$ select madzone.save_player_look(p_accent,p_backdrop,p_pins,p_revision); $$;

-- Include the organizer's chosen artwork on the same upcoming city game.
create or replace function madzone.team_screen_details() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('city', city.name, 'upcoming', (
    select jsonb_build_object('id', game.id, 'title', game.title, 'coverPath', game.cover_path,
      'startsAt', game.starts_at, 'timeZone', city.time_zone)
    from madzone.games game where game.city_slug = city.slug and game.published and game.moderated_at is null
      and game.starts_at > statement_timestamp()
      and not exists (select from madzone.game_run_control c where c.game_id = game.id and c.started_at is not null)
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

create function madzone.styled_team_profile() returns jsonb
language sql stable security definer set search_path = '' as $$
  select madzone.team_profile() || jsonb_build_object('accent',t.profile_accent)
    from madzone.team_members m join madzone.teams t on t.id=m.team_id
    where m.user_id=auth.uid();
$$;

create or replace function public.team_profile() returns jsonb
language sql stable security invoker set search_path = '' as $$ select madzone.styled_team_profile(); $$;

create function madzone.save_team_accent(p_team uuid,p_accent text,p_previous text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  before_color text;
begin
  perform madzone.require_player_profile();
  select t.profile_accent into before_color from madzone.teams t
    join madzone.team_members m on m.team_id=t.id
    where t.id=p_team and m.user_id=auth.uid() and (m.is_deputy or t.captain_id=m.user_id)
    for update of t,m;
  if not found then raise exception 'team_access' using errcode = '42501'; end if;
  if before_color = p_accent then return before_color; end if;
  if before_color is distinct from p_previous then raise exception 'look_changed' using errcode='40001'; end if;
  update madzone.teams set profile_accent=p_accent where id=p_team;
  return p_accent;
end;
$$;
create function public.save_team_accent(p_team uuid,p_accent text,p_previous text) returns text
language sql security invoker set search_path = '' as $$ select madzone.save_team_accent(p_team,p_accent,p_previous); $$;

revoke all on function madzone.visible_look(madzone.player_looks,jsonb), madzone.allowed_profile_medal(text,jsonb)
  from public,anon,authenticated;
revoke all on function madzone.styled_player_card(text),madzone.styled_team_profile(),
  madzone.save_player_look(text,text,text[],integer),public.save_player_look(text,text,text[],integer),
  madzone.save_team_accent(uuid,text,text),public.save_team_accent(uuid,text,text) from public,anon;
grant execute on function madzone.styled_player_card(text),madzone.styled_team_profile(),
  madzone.save_player_look(text,text,text[],integer),public.save_player_look(text,text,text[],integer),
  madzone.save_team_accent(uuid,text,text),public.save_team_accent(uuid,text,text) to authenticated;
notify pgrst, 'reload schema';
