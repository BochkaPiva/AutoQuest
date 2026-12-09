alter table madzone.teams
  add column motto text check (char_length(motto) <= 120 and motto !~ '[[:cntrl:]]'),
  add column picture bytea check (octet_length(picture) <= 98304);
alter table madzone.team_members add column is_deputy boolean not null default false;

create table madzone.team_creation_requests (
  id uuid primary key,
  applicant_id uuid not null references public.profiles(id) on delete cascade,
  city_slug text not null references madzone.cities(slug),
  name text not null check (char_length(name) between 3 and 40 and name !~ '[[:cntrl:]]'),
  motto text check (char_length(motto) <= 120 and motto !~ '[[:cntrl:]]'),
  picture bytea check (octet_length(picture) <= 98304),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reason text,
  team_id uuid references madzone.teams(id) on delete set null,
  created_at timestamptz not null default statement_timestamp(),
  reviewed_at timestamptz
);
create unique index team_creation_pending_player on madzone.team_creation_requests(applicant_id) where status = 'pending';
create unique index team_creation_pending_name on madzone.team_creation_requests(lower(name)) where status = 'pending';
create index team_creation_applicant_idx on madzone.team_creation_requests(applicant_id, created_at desc, id);
create index team_creation_queue_idx on madzone.team_creation_requests(status, created_at, id);

create table madzone.team_management_log (
  request_id uuid primary key,
  team_id uuid not null references madzone.teams(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  target_id uuid,
  action text not null,
  created_at timestamptz not null default statement_timestamp()
);

create table madzone.player_restrictions (
  player_id uuid primary key references public.profiles(id) on delete cascade,
  reason text not null
);

create table madzone.platform_moderation_log (
  request_id uuid primary key,
  actor_id uuid references public.profiles(id) on delete set null,
  subject_id uuid not null,
  subject text not null,
  action text not null,
  reason text,
  created_at timestamptz not null default statement_timestamp()
);
create index platform_moderation_log_date_idx on madzone.platform_moderation_log(created_at desc, request_id);

alter table madzone.team_creation_requests enable row level security;
alter table madzone.team_management_log enable row level security;
alter table madzone.player_restrictions enable row level security;
alter table madzone.platform_moderation_log enable row level security;
revoke all on madzone.team_creation_requests, madzone.team_management_log,
  madzone.player_restrictions, madzone.platform_moderation_log from public, anon, authenticated;

alter table madzone.games add column moderated_at timestamptz;
alter table madzone.game_drafts add column moderated_at timestamptz;

create function madzone.require_platform_owner(p_fresh boolean) returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  enrolled uuid;
begin
  select factor_id into enrolled from madzone.platform_admins where player_id = actor;
  if enrolled is null or not madzone.verified_admin_factor(actor, enrolled) then
    raise exception 'platform_forbidden' using errcode = '42501';
  end if;
  if madzone.admin_mfa_factor(p_fresh) is distinct from enrolled then
    raise exception 'fresh_mfa_required' using errcode = '42501';
  end if;
end;
$$;

-- Check the restriction for each Data API request, including requests using an existing session.
create function madzone.check_player_restriction() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.jwt() ->> 'role') = 'authenticated' and exists (
    select 1 from madzone.player_restrictions where player_id = (select auth.uid())
  ) then raise exception 'player_restricted' using errcode = '42501'; end if;
end;
$$;

do $$
begin
  if exists (
    select 1 from pg_db_role_setting s join pg_roles r on r.oid = s.setrole
    cross join lateral unnest(s.setconfig) as config(value)
    where r.rolname = 'authenticator' and value like 'pgrst.db_pre_request=%'
      and value <> 'pgrst.db_pre_request=madzone.check_player_restriction'
  ) then raise exception 'Data API already has a request hook'; end if;
end;
$$;
alter role authenticator set pgrst.db_pre_request = 'madzone.check_player_restriction';
notify pgrst, 'reload config';

create function madzone.decode_team_picture(p_picture text) returns bytea
language plpgsql immutable set search_path = '' as $$
declare
  picture bytea;
begin
  if p_picture is null then return null; end if;
  if char_length(p_picture) > 131072 or p_picture !~ '^[A-Za-z0-9+/]+={0,2}$' then
    raise exception 'invalid_picture';
  end if;
  begin
    picture := decode(p_picture, 'base64');
  exception when invalid_parameter_value then
    raise exception 'invalid_picture';
  end;
  if octet_length(picture) not between 20 and 98304
     or substring(picture from 1 for 4) <> '\x52494646'::bytea
     or substring(picture from 9 for 4) <> '\x57454250'::bytea then raise exception 'invalid_picture'; end if;
  return picture;
end;
$$;

create function madzone.telegram_allowed_for(p_player uuid) returns boolean
language sql stable set search_path = '' as $$
  select not exists (select 1 from madzone.telegram_team_rule)
    or exists (select 1 from madzone.telegram_connections where player_id = p_player and reachable);
$$;

create function madzone.submit_team_creation(p_id uuid, p_name text, p_motto text, p_picture text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  city text;
  team_name text := btrim(regexp_replace(normalize(p_name), '[[:blank:]]+', ' ', 'g'));
  team_motto text := nullif(btrim(normalize(p_motto)), '');
begin
  perform madzone.require_player_profile();
  select home_city into city from public.profiles where id = actor for update;
  if exists (select 1 from madzone.team_creation_requests where id = p_id and applicant_id = actor) then return p_id; end if;
  if not madzone.telegram_allowed_for(actor) then raise exception 'telegram_required'; end if;
  if exists (select 1 from madzone.team_members where user_id = actor) then raise exception 'already_in_team'; end if;
  if p_id is null or team_name is null or char_length(team_name) not between 3 and 40
    or team_name ~ '[[:cntrl:]]' then raise exception 'invalid_name'; end if;
  if char_length(team_motto) > 120 or team_motto ~ '[[:cntrl:]]' then raise exception 'invalid_motto'; end if;
  if exists (select 1 from madzone.team_creation_requests where applicant_id = actor and status = 'pending') then
    raise exception 'creation_pending';
  end if;
  if (select count(*) from madzone.team_creation_requests where applicant_id = actor
      and created_at > statement_timestamp() - interval '24 hours') >= 5 then raise exception 'creation_limit'; end if;
  if exists (select 1 from madzone.teams where lower(name) = lower(team_name)) then raise exception 'name_taken'; end if;

  insert into madzone.team_creation_requests(id, applicant_id, city_slug, name, motto, picture)
  values (p_id, actor, city, team_name, team_motto, madzone.decode_team_picture(p_picture));
  return p_id;
exception when unique_violation then
  raise exception 'name_taken';
end;
$$;

create or replace function public.create_team(team_name text) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception 'moderation_required' using errcode = '42501';
end;
$$;
revoke execute on function madzone.create_team(text) from public, anon, authenticated;

create function madzone.moderate_team_creation(p_id uuid, p_approve boolean, p_reason text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  item madzone.team_creation_requests;
  new_team uuid;
  decision text := case when p_approve then 'approved' else 'rejected' end;
  note text := nullif(btrim(p_reason), '');
begin
  perform madzone.require_platform_owner(true);
  if p_approve is null then raise exception 'invalid_decision'; end if;
  -- The applicant lock comes first, matching submission and preventing a submission/review deadlock.
  perform 1 from public.profiles where id = (select applicant_id from madzone.team_creation_requests where id = p_id) for update;
  select * into item from madzone.team_creation_requests where id = p_id for update;
  if not found then raise exception 'item_not_found'; end if;
  if item.status = decision then return decision; end if;
  if item.status <> 'pending' then raise exception 'decision_already_made'; end if;
  if not p_approve and (note is null or char_length(note) not between 3 and 300) then raise exception 'reason_required'; end if;

  if p_approve then
    if exists (select 1 from madzone.team_members where user_id = item.applicant_id) then
      raise exception 'player_in_team';
    end if;
    if exists (select 1 from madzone.player_restrictions where player_id = item.applicant_id) then
      raise exception 'player_restricted';
    end if;
    if not madzone.telegram_allowed_for(item.applicant_id) then raise exception 'telegram_required'; end if;
    insert into madzone.teams(name, city_slug, captain_id, motto, picture)
      values (item.name, item.city_slug, item.applicant_id, item.motto, item.picture) returning id into new_team;
    insert into madzone.team_members(user_id, team_id) values (item.applicant_id, new_team)
      on conflict (user_id) do nothing;
    if not found then raise exception 'player_in_team'; end if;
  end if;

  update madzone.team_creation_requests set status = decision, reason = case when not p_approve then note end,
    team_id = new_team, reviewed_at = statement_timestamp(), picture = null where id = item.id;
  insert into madzone.platform_moderation_log(request_id, actor_id, subject_id, subject, action, reason)
    values (gen_random_uuid(), actor, item.id, item.name, decision, case when not p_approve then note end);
  return decision;
exception when unique_violation then
  raise exception 'name_taken';
end;
$$;

create function madzone.my_team_creation() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', name, 'status', status, 'reason', reason)
  from madzone.team_creation_requests where applicant_id = (select auth.uid())
  order by created_at desc, id desc limit 1;
$$;

create function madzone.team_profile() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', t.id, 'motto', t.motto, 'hasPicture', t.picture is not null,
    'canManage', t.captain_id = m.user_id or m.is_deputy,
    'deputies', coalesce((select jsonb_agg(d.user_id) from madzone.team_members d
      where d.team_id = t.id and d.is_deputy), '[]'::jsonb))
  from madzone.teams t join madzone.team_members m on m.team_id = t.id
  where m.user_id = (select auth.uid());
$$;

create function madzone.team_picture(p_id uuid, p_application boolean) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  perform madzone.require_player_profile();
  if p_application then
    perform madzone.require_platform_owner(false);
    return (select encode(picture, 'base64') from madzone.team_creation_requests where id = p_id and status = 'pending');
  end if;
  return (select encode(picture, 'base64') from madzone.teams where id = p_id);
end;
$$;

create function madzone.platform_directory(p_section text, p_city text, p_search text, p_offset integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  needle text := lower(ltrim(left(coalesce(btrim(p_search), ''), 120), '@'));
  start_at integer := greatest(0, least(p_offset, 100000));
  rows jsonb;
begin
  perform madzone.require_platform_owner(false);

  if p_section = 'overview' then
    with players as (select home_city, count(*) as total from public.profiles where nickname is not null group by home_city),
    teams as (select city_slug, count(*) as total from madzone.teams group by city_slug),
    games as (select city_slug, count(*) as total from madzone.games where published group by city_slug),
    pending as (select city_slug, count(*) as total from madzone.team_creation_requests where status = 'pending' group by city_slug)
    select jsonb_build_object(
      'players', (select coalesce(sum(total),0) from players),
      'teams', (select coalesce(sum(total),0) from teams),
      'games', (select coalesce(sum(total),0) from games),
      'requests', (select coalesce(sum(total),0) from pending),
      'cities', coalesce(jsonb_agg(jsonb_build_object('slug', c.slug, 'name', c.name, 'admin', p.nickname,
        'players', coalesce(players.total,0), 'teams', coalesce(teams.total,0),
        'games', coalesce(games.total,0), 'requests', coalesce(pending.total,0)) order by c.name), '[]'::jsonb))
    into rows
    from madzone.cities c
    left join players on players.home_city = c.slug
    left join teams on teams.city_slug = c.slug
    left join games on games.city_slug = c.slug
    left join pending on pending.city_slug = c.slug
    left join madzone.city_admins a on a.city_slug = c.slug
    left join public.profiles p on p.id = a.player_id;
    return rows;
  end if;

  if p_section = 'players' then
    select jsonb_agg(to_jsonb(r)) into rows from (
      select p.id, p.nickname, p.display_name as name, c.name as city, t.name as team,
        x.reason as restriction, exists (select 1 from madzone.platform_admins a where a.player_id = p.id) as owner,
        coalesce((select jsonb_agg(ac.name order by ac.name) from madzone.city_admins a
          join madzone.cities ac on ac.slug = a.city_slug where a.player_id = p.id), '[]'::jsonb) as commands
      from public.profiles p left join madzone.cities c on c.slug = p.home_city
      left join madzone.team_members m on m.user_id = p.id left join madzone.teams t on t.id = m.team_id
      left join madzone.player_restrictions x on x.player_id = p.id
      where p.nickname is not null and (p_city is null or p.home_city = p_city)
        and (position(needle in p.nickname) > 0 or position(needle in lower(p.display_name)) > 0)
      order by p.nickname, p.id limit 31 offset start_at
    ) r;
  elsif p_section = 'requests' then
    select jsonb_agg(to_jsonb(r)) into rows from (
      select q.id, q.name, q.motto, p.nickname, c.name as city, q.created_at as "createdAt",
        q.status, q.reason, q.picture is not null as "hasPicture"
      from madzone.team_creation_requests q join public.profiles p on p.id = q.applicant_id
      join madzone.cities c on c.slug = q.city_slug
      where (p_city is null or q.city_slug = p_city)
        and (position(needle in lower(q.name)) > 0 or position(needle in p.nickname) > 0)
      order by (q.status = 'pending') desc, q.created_at desc, q.id limit 31 offset start_at
    ) r;
  elsif p_section = 'teams' then
    select jsonb_agg(to_jsonb(r)) into rows from (
      select t.id, t.name, t.motto, t.picture is not null as "hasPicture", p.nickname, c.name as city,
        (select count(*) from madzone.team_members m where m.team_id = t.id) as members
      from madzone.teams t left join public.profiles p on p.id = t.captain_id
      left join madzone.cities c on c.slug = coalesce(t.city_slug, p.home_city)
      where (p_city is null or c.slug = p_city) and position(needle in lower(t.name)) > 0
      order by lower(t.name), t.id limit 31 offset start_at
    ) r;
  elsif p_section = 'games' then
    select jsonb_agg(to_jsonb(r)) into rows from (
      select all_games.*, c.name as city from (
        select g.id, g.title as name, g.city_slug, g.starts_at as "startsAt", g.ranked,
          case when g.moderated_at is not null then 'archived' when g.published then 'published' else 'hidden' end as status,
          (select count(*) from madzone.game_entries e where e.game_id = g.id) as entries
        from madzone.games g
        union all
        select d.id, coalesce(nullif(d.payload ->> 'title',''), 'Без названия'), d.city_slug,
          null::timestamptz, false, case when d.moderated_at is not null then 'archived' else 'draft' end, 0
        from madzone.game_drafts d where d.game_id is null
      ) all_games join madzone.cities c on c.slug = all_games.city_slug
      where (p_city is null or c.slug = p_city) and position(needle in lower(all_games.name)) > 0
      order by (status = 'archived'), "startsAt" desc nulls first, name, id limit 31 offset start_at
    ) r;
  elsif p_section = 'history' then
    select jsonb_agg(to_jsonb(r)) into rows from (
      select q.request_id as id, q.subject as name, q.action, q.reason, p.nickname, q.created_at as "createdAt"
      from madzone.platform_moderation_log q left join public.profiles p on p.id = q.actor_id
      where position(needle in lower(q.subject)) > 0
      order by q.created_at desc, q.request_id limit 31 offset start_at
    ) r;
  end if;
  return coalesce(rows, '[]'::jsonb);
end;
$$;

create function madzone.change_platform_moderation(p_request uuid, p_target uuid, p_action text, p_reason text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  note text := btrim(p_reason);
  subject text;
  game madzone.games;
  draft madzone.game_drafts;
begin
  perform madzone.require_platform_owner(true);
  if p_request is null or p_target is null or note is null or char_length(note) not between 3 and 300
    then raise exception 'reason_required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_request::text, 85171));
  if exists (select 1 from madzone.platform_moderation_log
      where request_id = p_request and actor_id = actor and subject_id = p_target and action = p_action) then return 'ok'; end if;

  if p_action in ('restrict_player', 'restore_player') then
    select nickname into subject from public.profiles where id = p_target for update;
    if subject is null then raise exception 'item_not_found'; end if;
    if p_action = 'restrict_player' then
      if exists (select 1 from madzone.platform_admins where player_id = p_target)
        or exists (select 1 from madzone.city_admins where player_id = p_target)
        or exists (select 1 from madzone.game_operators o cross join lateral madzone.game_clock(o.game_id, clock_timestamp()) c
          where o.user_id = p_target and c.phase in ('active','paused')) then raise exception 'protected_player'; end if;
      insert into madzone.player_restrictions(player_id, reason) values (p_target, note) on conflict do nothing;
    else
      delete from madzone.player_restrictions where player_id = p_target;
    end if;
    if not found then return 'unchanged'; end if;
  elsif p_action = 'archive_draft' then
    select * into draft from madzone.game_drafts where id = p_target for update;
    if not found then raise exception 'item_not_found'; end if;
    if draft.moderated_at is not null then return 'unchanged'; end if;
    if draft.game_id is not null then raise exception 'protected_game'; end if;
    subject := coalesce(nullif(draft.payload ->> 'title', ''), 'Без названия');
    update madzone.game_drafts set moderated_at = statement_timestamp(), version = version + 1 where id = p_target;
  elsif p_action = 'archive_game' then
    -- Dispatcher locks routes first. Registration takes a share lock on the game.
    perform 1 from madzone.game_routes where game_id = p_target for update;
    select * into game from madzone.games where id = p_target for update;
    if not found then raise exception 'item_not_found'; end if;
    if game.moderated_at is not null then return 'unchanged'; end if;
    if game.ranked or exists (select 1 from madzone.game_entries where game_id = p_target)
      or exists (select 1 from madzone.game_run_control where game_id = p_target)
      or exists (select 1 from madzone.game_clock(p_target, clock_timestamp()) where phase in ('active','paused'))
      then raise exception 'protected_game'; end if;
    subject := game.title;
    update madzone.games set published = false, moderated_at = statement_timestamp() where id = p_target;
  else raise exception 'invalid_decision';
  end if;
  insert into madzone.platform_moderation_log(request_id, actor_id, subject_id, subject, action, reason)
    values (p_request, actor, p_target, subject, p_action, note);
  return 'ok';
end;
$$;

create function madzone.appoint_owner_to_city(p_city text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  factor uuid := madzone.admin_mfa_factor(true);
begin
  perform madzone.require_platform_owner(true);
  perform 1 from madzone.cities where slug = p_city for update;
  if not found then return 'forbidden'; end if;
  if exists (select 1 from madzone.city_admins where city_slug = p_city and player_id = actor and factor_id = factor)
    then return 'ok'; end if;
  if exists (select 1 from madzone.city_admin_invites where city_slug = p_city and state = 'pending' and expires_at > now())
    then return 'city_occupied'; end if;
  insert into madzone.city_admins(city_slug, player_id, factor_id) values (p_city, actor, factor)
  on conflict (city_slug) do nothing;
  if not found then return 'city_occupied'; end if;
  insert into madzone.admin_role_log(city_slug, actor_id, player_id, action) values (p_city, actor, actor, 'appoint_self');
  return 'ok';
end;
$$;

create or replace function public.change_city_access(action text, city text default null, nickname text default null,
  game uuid default null, invite uuid default null) returns text language plpgsql set search_path = '' as $$
begin
  if action = 'appoint_self' then
    return madzone.appoint_owner_to_city(city);
  end if;
  return madzone.change_city_access(action, city, nickname, game, invite);
exception when insufficient_privilege then
  if sqlerrm = 'fresh_mfa_required' then return 'mfa'; end if;
  raise;
end;
$$;

create function madzone.manage_team(p_request uuid, p_team uuid, p_action text, p_player uuid, p_motto text, p_picture text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  captain uuid;
  deputy boolean;
  note text := nullif(btrim(normalize(p_motto)), '');
begin
  perform madzone.require_player_profile();
  if p_request is null then raise exception 'invalid_decision'; end if;
  select captain_id into captain from madzone.teams where id = p_team for update;
  if not found then raise exception 'item_not_found'; end if;
  if exists (select 1 from madzone.team_management_log where request_id = p_request
    and actor_id = actor and team_id = p_team and action = p_action and target_id is not distinct from p_player) then return 'ok'; end if;
  select is_deputy into deputy from madzone.team_members where team_id = p_team and user_id = actor;
  if not found then raise exception 'not_captain'; end if;

  if p_action in ('edit', 'replace_picture', 'remove_picture') then
    if actor is distinct from captain and not deputy then raise exception 'not_captain'; end if;
    if char_length(note) > 120 or note ~ '[[:cntrl:]]' then raise exception 'invalid_motto'; end if;
    update madzone.teams set motto = note,
      picture = case when p_action = 'replace_picture' then madzone.decode_team_picture(p_picture)
        when p_action = 'remove_picture' then null else picture end
      where id = p_team;
  elsif p_action in ('promote', 'demote', 'transfer') then
    if captain is distinct from actor then raise exception 'not_captain'; end if;
    if p_player = actor or not exists (select 1 from madzone.team_members where team_id = p_team and user_id = p_player)
      or exists (select 1 from madzone.player_restrictions where player_id = p_player) then raise exception 'invalid_player'; end if;
    update madzone.team_members set is_deputy = (p_action = 'promote')
      where user_id = p_player and (p_action = 'transfer' or is_deputy <> (p_action = 'promote'));
    if not found then return 'unchanged'; end if;
    if p_action = 'transfer' then
      update madzone.teams set captain_id = p_player where id = p_team;
      update madzone.team_members set is_deputy = false where user_id = actor;
    end if;
  else raise exception 'invalid_decision';
  end if;
  insert into madzone.team_management_log(request_id, team_id, actor_id, target_id, action)
    values (p_request, p_team, actor, p_player, p_action);
  return 'ok';
end;
$$;

create or replace function madzone.invite_to_team(player_nickname text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  crew uuid;
  player uuid;
  captain uuid;
begin
  select t.id, t.captain_id into crew, captain from madzone.teams t
    join madzone.team_members m on m.team_id = t.id where m.user_id = actor for update of t;
  if crew is null or (captain is distinct from actor and not exists (
    select 1 from madzone.team_members where team_id = crew and user_id = actor and is_deputy
  )) then raise exception 'not_captain'; end if;
  if (select count(*) from madzone.team_invites where team_id = crew and created_at > now() - interval '1 hour') >= 20
    then raise exception 'invite_limit'; end if;
  select id into player from public.profiles where nickname = lower(btrim(player_nickname)) and home_city is not null;
  if player is null then raise exception 'player_not_found'; end if;
  if exists (select 1 from madzone.team_members where user_id = player) then raise exception 'player_in_team'; end if;
  insert into madzone.team_invites(team_id, invitee_id) values (crew, player)
    on conflict (team_id, invitee_id) where status = 'pending' do nothing;
  if not found then raise exception 'already_invited'; end if;
end;
$$;

create function public.submit_team_creation(request_id uuid, name text, motto text default null, picture text default null)
returns uuid language sql set search_path = '' as $$ select madzone.submit_team_creation(request_id, name, motto, picture); $$;
create function public.moderate_team_creation(request_id uuid, approve boolean, reason text default null)
returns text language sql set search_path = '' as $$ select madzone.moderate_team_creation(request_id, approve, reason); $$;
create function public.my_team_creation()
returns jsonb language sql stable set search_path = '' as $$ select madzone.my_team_creation(); $$;
create function public.team_profile()
returns jsonb language sql stable set search_path = '' as $$ select madzone.team_profile(); $$;
create function public.team_picture(id uuid, application boolean)
returns text language sql stable set search_path = '' as $$ select madzone.team_picture(id, application); $$;
create function public.manage_team(request_id uuid, team uuid, action text, player uuid default null,
  motto text default null, picture text default null)
returns text language sql set search_path = '' as $$ select madzone.manage_team(request_id, team, action, player, motto, picture); $$;
create function public.platform_directory(section text, city text default null, search text default null, page_offset integer default 0)
returns jsonb language sql stable set search_path = '' as $$ select madzone.platform_directory(section, city, search, page_offset); $$;
create function public.change_platform_moderation(request_id uuid, target uuid, action text, reason text)
returns text language sql set search_path = '' as $$ select madzone.change_platform_moderation(request_id, target, action, reason); $$;

revoke all on function madzone.require_platform_owner(boolean), madzone.decode_team_picture(text),
  madzone.telegram_allowed_for(uuid), madzone.check_player_restriction(),
  madzone.appoint_owner_to_city(text), madzone.submit_team_creation(uuid,text,text,text),
  madzone.moderate_team_creation(uuid,boolean,text), madzone.my_team_creation(), madzone.team_profile(),
  madzone.team_picture(uuid,boolean), madzone.manage_team(uuid,uuid,text,uuid,text,text),
  madzone.platform_directory(text,text,text,integer), madzone.change_platform_moderation(uuid,uuid,text,text),
  public.submit_team_creation(uuid,text,text,text), public.moderate_team_creation(uuid,boolean,text), public.my_team_creation(),
  public.team_profile(), public.team_picture(uuid,boolean), public.manage_team(uuid,uuid,text,uuid,text,text),
  public.platform_directory(text,text,text,integer), public.change_platform_moderation(uuid,uuid,text,text)
  from public, anon, authenticated;

grant execute on function madzone.check_player_restriction() to anon, authenticated, service_role;
grant execute on function madzone.appoint_owner_to_city(text), madzone.submit_team_creation(uuid,text,text,text),
  madzone.moderate_team_creation(uuid,boolean,text), madzone.my_team_creation(), madzone.team_profile(),
  madzone.team_picture(uuid,boolean), madzone.manage_team(uuid,uuid,text,uuid,text,text),
  madzone.platform_directory(text,text,text,integer), madzone.change_platform_moderation(uuid,uuid,text,text),
  public.submit_team_creation(uuid,text,text,text), public.moderate_team_creation(uuid,boolean,text), public.my_team_creation(),
  public.team_profile(), public.team_picture(uuid,boolean), public.manage_team(uuid,uuid,text,uuid,text,text),
  public.platform_directory(text,text,text,integer), public.change_platform_moderation(uuid,uuid,text,text) to authenticated;
