create table madzone.cities (
  slug text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null,
  time_zone text not null
);

insert into madzone.cities (slug, name, time_zone) values
  ('omsk', 'Омск', 'Asia/Omsk'),
  ('novosibirsk', 'Новосибирск', 'Asia/Novosibirsk');

alter table public.profiles
  add column home_city text references madzone.cities (slug);

create table madzone.games (
  id uuid primary key default gen_random_uuid(),
  city_slug text not null references madzone.cities (slug),
  title text not null check (char_length(btrim(title)) between 3 and 100),
  summary text not null default '',
  published boolean not null default false,
  ranked boolean not null default true,
  starts_at timestamptz not null,
  registration_closes_at timestamptz not null check (registration_closes_at <= starts_at),
  meeting_point text check (btrim(meeting_point) <> ''),
  meeting_lat numeric check (meeting_lat between -90 and 90),
  meeting_lng numeric check (meeting_lng between -180 and 180),
  min_players smallint not null default 2,
  max_players smallint not null default 6,
  check (min_players between 1 and max_players and max_players <= 20),
  check ((meeting_lat is null) = (meeting_lng is null)),
  check (meeting_lat is null or meeting_point is not null)
);

create index games_published_start_idx on madzone.games (starts_at, id) where published;
create index games_city_start_idx on madzone.games (city_slug, starts_at);

create table madzone.game_entries (
  game_id uuid references madzone.games (id) on delete cascade,
  team_id uuid references madzone.teams (id),
  locked_at timestamptz,
  primary key (game_id, team_id)
);

create index game_entries_team_idx on madzone.game_entries (team_id);

create table madzone.game_roster (
  game_id uuid,
  team_id uuid,
  player_id uuid references public.profiles (id) on delete cascade,
  guest_status text check (guest_status in ('pending', 'accepted', 'declined')),
  primary key (game_id, team_id, player_id),
  foreign key (game_id, team_id) references madzone.game_entries (game_id, team_id) on delete cascade
);

create index game_roster_player_idx on madzone.game_roster (player_id, game_id);

-- A finalized lineup becomes the source of truth for game-room access and results.
create table madzone.game_starters (
  game_id uuid,
  team_id uuid not null,
  player_id uuid references public.profiles (id) on delete cascade,
  is_guest boolean not null,
  primary key (game_id, player_id),
  foreign key (game_id, team_id) references madzone.game_entries (game_id, team_id) on delete cascade
);

create index game_starters_entry_idx on madzone.game_starters (game_id, team_id);
create index game_starters_player_idx on madzone.game_starters (player_id);

alter table madzone.cities enable row level security;
alter table madzone.games enable row level security;
alter table madzone.game_entries enable row level security;
alter table madzone.game_roster enable row level security;
alter table madzone.game_starters enable row level security;
revoke all on madzone.cities, madzone.games, madzone.game_entries, madzone.game_roster, madzone.game_starters
  from public, anon, authenticated;

create function madzone.game_cities() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('slug', slug, 'name', name, 'timeZone', time_zone)
    order by name), '[]'::jsonb) from madzone.cities;
$$;

create function madzone.game_catalog(city text, since timestamptz, game uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(to_jsonb(announcement) order by announcement."startsAt", announcement.id), '[]'::jsonb)
  from (
    select g.id, g.title, g.summary, g.ranked, g.starts_at as "startsAt",
      g.registration_closes_at as "registrationClosesAt", g.registration_closes_at > now() as "registrationOpen",
      g.min_players as "minPlayers", g.max_players as "maxPlayers",
      jsonb_build_object('slug', c.slug, 'name', c.name, 'timeZone', c.time_zone) as city,
      case when g.meeting_point is not null then
        jsonb_build_object('label', g.meeting_point, 'lat', g.meeting_lat, 'lng', g.meeting_lng)
      end as "meetingPoint"
    from madzone.games g
    join madzone.cities c on c.slug = g.city_slug
    where g.published and (city is null or g.city_slug = city)
      and ((game is not null and g.id = game) or (game is null and g.starts_at >= coalesce(since, now())))
    order by g.starts_at, g.id
    limit 100
  ) announcement;
$$;

-- All roster mutations take the game lock before the entry lock.
create function madzone.lock_registration_game(target_game uuid) returns madzone.games
language plpgsql set search_path = ''
as $$
declare
  event madzone.games;
begin
  select * into event from madzone.games where id = target_game and published for share;
  if not found then raise exception 'registration_closed'; end if;
  return event;
end;
$$;

create function madzone.captain_game_team() returns uuid
language plpgsql set search_path = ''
as $$
declare
  team uuid;
begin
  select id into team from madzone.teams where captain_id = (select auth.uid());
  if team is null then raise exception 'not_captain'; end if;
  return team;
end;
$$;

create function madzone.edit_game_roster(game uuid, members uuid[], guests text[]) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  team uuid := madzone.captain_game_team();
  event madzone.games := madzone.lock_registration_game(game);
  draft madzone.game_entries;
  own_players uuid[];
  guest_players uuid[];
begin
  if members is null or guests is null or cardinality(members) + cardinality(guests) > event.max_players then
    raise exception 'invalid_roster_size';
  end if;

  insert into madzone.game_entries (game_id, team_id) values (game, team) on conflict do nothing;
  select * into draft from madzone.game_entries where game_id = game and team_id = team for update;
  if draft.locked_at is not null then raise exception 'roster_locked'; end if;
  if event.registration_closes_at <= clock_timestamp() then raise exception 'registration_closed'; end if;

  own_players := array(select user_id from madzone.team_members where team_id = team and user_id = any(members));
  if cardinality(own_players) <> cardinality(members) then raise exception 'invalid_members'; end if;

  guest_players := array(
    select p.id from public.profiles p
    where lower(p.nickname) in (select lower(btrim(nickname)) from unnest(guests) as guest(nickname))
      and not exists (select 1 from madzone.team_members m where m.user_id = p.id and m.team_id = team)
  );
  if cardinality(guest_players) <> cardinality(guests) then raise exception 'invalid_guests'; end if;

  delete from madzone.game_roster r where r.game_id = game and r.team_id = team
    and not (r.player_id = any(own_players || guest_players));
  insert into madzone.game_roster (game_id, team_id, player_id, guest_status)
    select game, team, player, null from unnest(own_players) as member(player)
    union all
    select game, team, player, 'pending' from unnest(guest_players) as guest(player)
    on conflict (game_id, team_id, player_id) do update set guest_status = excluded.guest_status
    where (madzone.game_roster.guest_status is null) <> (excluded.guest_status is null);
end;
$$;

create function madzone.answer_game_guest(game uuid, team uuid, accept boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  event madzone.games;
  draft madzone.game_entries;
begin
  if actor is null or accept is null then raise exception 'invite_unavailable'; end if;
  if not exists (
    select 1 from madzone.game_roster
    where game_id = game and team_id = team and player_id = actor and guest_status is not null
  ) then raise exception 'invite_unavailable'; end if;

  event := madzone.lock_registration_game(game);
  select * into draft from madzone.game_entries where game_id = game and team_id = team for update;
  if draft.locked_at is not null then raise exception 'roster_locked'; end if;
  if event.registration_closes_at <= clock_timestamp() then raise exception 'registration_closed'; end if;

  update madzone.game_roster set guest_status = case when accept then 'accepted' else 'declined' end
    where game_id = game and team_id = team and player_id = actor and guest_status is not null;
  if not found then raise exception 'invite_unavailable'; end if;
end;
$$;

create function madzone.lock_game_roster(game uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  team uuid := madzone.captain_game_team();
  event madzone.games := madzone.lock_registration_game(game);
  draft madzone.game_entries;
  player_count integer;
  own_count integer;
  all_guests_confirmed boolean;
  inserted_count integer;
begin
  select * into draft from madzone.game_entries where game_id = game and team_id = team for update;
  if not found then raise exception 'roster_missing'; end if;
  if draft.locked_at is not null then return; end if;
  if event.registration_closes_at <= clock_timestamp() then raise exception 'registration_closed'; end if;

  select count(*), count(*) filter (where r.guest_status is null),
    coalesce(bool_and(r.guest_status is null or r.guest_status = 'accepted'), true)
  into player_count, own_count, all_guests_confirmed
  from madzone.game_roster r where r.game_id = game and r.team_id = team;

  if player_count not between event.min_players and event.max_players then raise exception 'invalid_roster_size'; end if;
  if not all_guests_confirmed then raise exception 'unconfirmed_guests'; end if;
  if event.ranked and own_count * 2 < player_count then raise exception 'too_few_members'; end if;

  if exists (
    select 1 from madzone.game_roster r
    left join madzone.team_members m on m.user_id = r.player_id and m.team_id = team
    where r.game_id = game and r.team_id = team and (r.guest_status is null) <> (m.user_id is not null)
  ) then raise exception 'membership_changed'; end if;

  insert into madzone.game_starters (game_id, team_id, player_id, is_guest)
    select game, team, r.player_id, r.guest_status is not null
    from madzone.game_roster r where r.game_id = game and r.team_id = team order by r.player_id
    on conflict (game_id, player_id) do nothing;
  get diagnostics inserted_count = row_count;
  if inserted_count <> player_count then raise exception 'player_already_registered'; end if;

  update madzone.game_entries set locked_at = clock_timestamp() where game_id = game and team_id = team;
end;
$$;

create function madzone.submit_game_roster(game uuid, members uuid[], guests text[]) returns void
language sql security invoker set search_path = ''
as $$
  select madzone.edit_game_roster(game, members, guests);
  select madzone.lock_game_roster(game);
$$;

create function madzone.game_roster_workspace(game uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  with viewer as (select auth.uid() as id),
  captain as (
    select t.id, t.name from madzone.teams t, viewer where t.captain_id = viewer.id
  )
  select jsonb_build_object(
    'registrationOpen', g.registration_closes_at > now(),
    'captainRoster', (
      select jsonb_build_object(
        'teamName', t.name, 'hasDraft', e.game_id is not null, 'lockedAt', e.locked_at,
        'members', coalesce((
          select jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname,
            'selected', r.player_id is not null, 'isCaptain', p.id = viewer.id)
            order by (p.id = viewer.id) desc, lower(p.nickname))
          from madzone.team_members m
          join public.profiles p on p.id = m.user_id
          left join madzone.game_roster r on r.game_id = game and r.team_id = t.id and r.player_id = p.id
          where m.team_id = t.id
        ), '[]'::jsonb),
        'guests', coalesce((
          select jsonb_agg(jsonb_build_object('nickname', p.nickname, 'status', r.guest_status) order by lower(p.nickname))
          from madzone.game_roster r join public.profiles p on p.id = r.player_id
          where r.game_id = game and r.team_id = t.id and r.guest_status is not null
        ), '[]'::jsonb),
        'lineup', coalesce((
          select jsonb_agg(jsonb_build_object('nickname', p.nickname, 'isGuest', s.is_guest)
            order by s.is_guest, lower(p.nickname))
          from madzone.game_starters s join public.profiles p on p.id = s.player_id
          where s.game_id = game and s.team_id = t.id
        ), '[]'::jsonb)
      )
      from captain t left join madzone.game_entries e on e.game_id = game and e.team_id = t.id
    ),
    'guestInvites', coalesce((
      select jsonb_agg(jsonb_build_object('teamId', t.id, 'teamName', t.name, 'status', r.guest_status,
        'lockedAt', e.locked_at) order by t.name)
      from madzone.game_roster r
      join madzone.teams t on t.id = r.team_id
      join madzone.game_entries e on e.game_id = r.game_id and e.team_id = r.team_id
      where r.game_id = game and r.player_id = viewer.id and r.guest_status is not null
    ), '[]'::jsonb),
    'assignment', (
      select jsonb_build_object('teamName', t.name, 'isGuest', s.is_guest)
      from madzone.game_starters s join madzone.teams t on t.id = s.team_id
      where s.game_id = game and s.player_id = viewer.id
    )
  )
  from viewer, madzone.games g where viewer.id is not null and g.id = game and g.published;
$$;

-- Public entry points retain caller privileges. The madzone schema stays out of the Data API.
create function public.game_cities() returns jsonb language sql stable set search_path = ''
as $$ select madzone.game_cities(); $$;
create function public.game_catalog(city text default null, since timestamptz default null, game uuid default null)
returns jsonb language sql stable set search_path = ''
as $$ select madzone.game_catalog(city, since, game); $$;
create function public.game_roster_workspace(game uuid) returns jsonb language sql stable set search_path = ''
as $$ select madzone.game_roster_workspace(game); $$;
create function public.edit_game_roster(game uuid, members uuid[], guests text[]) returns void language sql set search_path = ''
as $$ select madzone.edit_game_roster(game, members, guests); $$;
create function public.answer_game_guest(game uuid, team uuid, accept boolean) returns void language sql set search_path = ''
as $$ select madzone.answer_game_guest(game, team, accept); $$;
create function public.lock_game_roster(game uuid) returns void language sql set search_path = ''
as $$ select madzone.lock_game_roster(game); $$;
create function public.submit_game_roster(game uuid, members uuid[], guests text[]) returns void language sql set search_path = ''
as $$ select madzone.submit_game_roster(game, members, guests); $$;

revoke execute on function madzone.lock_registration_game(uuid), madzone.captain_game_team()
  from public, anon, authenticated;
revoke execute on function
  public.game_cities(), public.game_catalog(text, timestamptz, uuid),
  madzone.game_cities(), madzone.game_catalog(text, timestamptz, uuid),
  public.game_roster_workspace(uuid), public.edit_game_roster(uuid, uuid[], text[]),
  public.answer_game_guest(uuid, uuid, boolean), public.lock_game_roster(uuid), public.submit_game_roster(uuid, uuid[], text[]),
  madzone.game_roster_workspace(uuid), madzone.edit_game_roster(uuid, uuid[], text[]),
  madzone.answer_game_guest(uuid, uuid, boolean), madzone.lock_game_roster(uuid), madzone.submit_game_roster(uuid, uuid[], text[])
  from public, anon, authenticated;
grant usage on schema madzone to anon;
grant execute on function public.game_cities(), public.game_catalog(text, timestamptz, uuid),
  madzone.game_cities(), madzone.game_catalog(text, timestamptz, uuid) to anon, authenticated;
grant execute on function
  public.game_roster_workspace(uuid), public.edit_game_roster(uuid, uuid[], text[]),
  public.answer_game_guest(uuid, uuid, boolean), public.lock_game_roster(uuid), public.submit_game_roster(uuid, uuid[], text[]),
  madzone.game_roster_workspace(uuid), madzone.edit_game_roster(uuid, uuid[], text[]),
  madzone.answer_game_guest(uuid, uuid, boolean), madzone.lock_game_roster(uuid), madzone.submit_game_roster(uuid, uuid[], text[]) to authenticated;
