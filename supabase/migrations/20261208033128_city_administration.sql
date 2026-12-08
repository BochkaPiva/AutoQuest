create table madzone.platform_admins (
  player_id uuid primary key references public.profiles (id) on delete cascade,
  factor_id uuid not null,
  created_at timestamptz not null default now()
);

create table madzone.city_admins (
  city_slug text primary key references madzone.cities (slug) on delete cascade,
  player_id uuid not null references public.profiles (id) on delete cascade,
  factor_id uuid not null,
  granted_at timestamptz not null default now()
);
create index city_admins_player_idx on madzone.city_admins (player_id);

create table madzone.city_admin_invites (
  id uuid primary key default gen_random_uuid(),
  city_slug text not null references madzone.cities (slug) on delete cascade,
  player_id uuid not null references public.profiles (id) on delete cascade,
  issued_by uuid references public.profiles (id) on delete set null,
  state text not null default 'pending' check (state in ('pending','accepted','declined','revoked','expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '48 hours')
);
create unique index city_admin_invites_pending_idx on madzone.city_admin_invites(city_slug) where state = 'pending';
create index city_admin_invites_player_idx on madzone.city_admin_invites(player_id);
create index city_admin_invites_issuer_idx on madzone.city_admin_invites(issued_by);

create table madzone.admin_role_log (
  id bigint generated always as identity primary key,
  city_slug text not null references madzone.cities(slug),
  actor_id uuid references public.profiles(id) on delete set null,
  player_id uuid references public.profiles(id) on delete set null,
  action text not null,
  game_id uuid references madzone.games(id) on delete set null,
  created_at timestamptz not null default now()
);
create index admin_role_log_city_idx on madzone.admin_role_log(city_slug, id desc);
create index admin_role_log_actor_idx on madzone.admin_role_log(actor_id);
create index admin_role_log_player_idx on madzone.admin_role_log(player_id);
create index admin_role_log_game_idx on madzone.admin_role_log(game_id);

alter table madzone.platform_admins enable row level security;
alter table madzone.city_admins enable row level security;
alter table madzone.city_admin_invites enable row level security;
alter table madzone.admin_role_log enable row level security;
revoke all on madzone.platform_admins, madzone.city_admins, madzone.city_admin_invites, madzone.admin_role_log
  from public, anon, authenticated;

alter table madzone.team_creators add column city_slug text references madzone.cities (slug) on delete cascade;
alter table madzone.teams add column city_slug text references madzone.cities (slug);
create index team_creators_city_idx on madzone.team_creators(city_slug) where city_slug is not null;
create index teams_city_idx on madzone.teams(city_slug) where city_slug is not null;

create function madzone.inherit_team_city() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.city_slug is null then
    select c.city_slug into new.city_slug from madzone.team_creators c where c.user_id = new.captain_id;
  end if;
  return new;
end;
$$;
create trigger inherit_team_city before insert on madzone.teams for each row execute function madzone.inherit_team_city();

create function madzone.verified_admin_factor(p_player uuid, p_factor uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (select 1 from auth.mfa_factors f where f.id = p_factor and f.user_id = p_player
    and f.factor_type = 'totp' and f.status = 'verified');
$$;

create function madzone.admin_mfa_factor(p_fresh boolean) returns uuid
language sql stable set search_path = ''
as $$
  select f.id from auth.sessions s
  join auth.mfa_factors f on f.id = s.factor_id and f.user_id = s.user_id and f.factor_type = 'totp' and f.status = 'verified'
  where s.user_id = (select auth.uid())
    and s.id = nullif(auth.jwt()->>'session_id', '')::uuid and s.aal = 'aal2' and auth.jwt()->>'aal' = 'aal2'
    and (s.not_after is null or s.not_after > statement_timestamp())
    and (not p_fresh or exists (select 1 from auth.mfa_amr_claims a where a.session_id = s.id
      and a.authentication_method = 'totp' and a.updated_at >= statement_timestamp() - interval '5 minutes'));
$$;

create function madzone.city_admin_workspace() returns jsonb
language sql stable security definer set search_path = ''
as $$
  with viewer as (
    select auth.uid() as id, madzone.admin_mfa_factor(false) as factor, madzone.admin_mfa_factor(true) is not null as fresh
  ), access as (
    select v.*, exists (select 1 from madzone.platform_admins p where p.player_id = v.id
      and madzone.verified_admin_factor(v.id, p.factor_id)) as has_owner_role,
      exists (select 1 from madzone.platform_admins p where p.player_id = v.id and p.factor_id = v.factor) as owner,
      exists (select 1 from madzone.city_admins a where a.player_id = v.id
        and madzone.verified_admin_factor(v.id, a.factor_id)) as has_city_role
    from viewer v
  )
  select jsonb_build_object('owner', a.owner, 'fresh', a.fresh,
    'hasAdminRole', a.has_owner_role or a.has_city_role,
    'invites', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'city', c.name, 'expiresAt', i.expires_at) order by i.expires_at)
      from madzone.city_admin_invites i join madzone.cities c on c.slug = i.city_slug
      where i.player_id = a.id and i.state = 'pending' and i.expires_at > statement_timestamp()
    ), '[]'::jsonb),
    'cities', coalesce((
      select jsonb_agg(jsonb_build_object(
        'slug', c.slug, 'name', c.name, 'admin', admin.nickname,
        'pending', case when a.owner then (
          select p.nickname from madzone.city_admin_invites i join public.profiles p on p.id = i.player_id
          where i.city_slug = c.slug and i.state = 'pending' and i.expires_at > statement_timestamp()
        ) end,
        'authors', coalesce((select jsonb_agg(p.nickname order by p.nickname) from madzone.game_author_cities grant_row
          join public.profiles p on p.id = grant_row.player_id where grant_row.city_slug = c.slug), '[]'::jsonb),
        'captains', coalesce((select jsonb_agg(p.nickname order by p.nickname) from madzone.team_creators grant_row
          join public.profiles p on p.id = grant_row.user_id where grant_row.city_slug = c.slug), '[]'::jsonb),
        'teams', coalesce((select jsonb_agg(t.name order by t.name) from madzone.teams t where t.city_slug = c.slug), '[]'::jsonb),
        'games', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'title', g.title, 'operators',
          coalesce((select jsonb_agg(p.nickname order by p.nickname) from madzone.game_operators o
            join public.profiles p on p.id = o.user_id where o.game_id = g.id), '[]'::jsonb))
          order by g.starts_at desc) from (
          select g.id, g.title, g.starts_at from madzone.games g where g.city_slug = c.slug and g.published
          order by g.starts_at desc limit 30
        ) g), '[]'::jsonb)
      ) order by c.name) from madzone.cities c
      left join madzone.city_admins holder on holder.city_slug = c.slug
      left join public.profiles admin on holder.player_id = admin.id
      where a.owner or (holder.player_id = a.id and holder.factor_id = a.factor)
    ), '[]'::jsonb))
  from access a where a.id is not null;
$$;

create function madzone.change_city_access(p_action text, p_city text, p_nickname text, p_game uuid, p_invite uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  factor uuid := madzone.admin_mfa_factor(true);
  owner boolean;
  city text := p_city;
  player uuid;
  invite madzone.city_admin_invites;
  original_state text;
  phase text;
begin
  perform madzone.require_player_profile();
  if factor is null then return 'mfa'; end if;
  if p_action is null or p_action not in ('invite','revoke_admin','cancel_invite','accept','decline',
    'grant_author','revoke_author','grant_captain','revoke_captain','grant_operator','revoke_operator') then return 'invalid'; end if;
  if p_action in ('accept','decline') then
    select i.city_slug into city from madzone.city_admin_invites i where i.id = p_invite and i.player_id = actor;
    if not found then return 'invitation_unavailable'; end if;
  end if;
  perform 1 from madzone.cities c where c.slug = city for update;
  if not found then return 'forbidden'; end if;
  owner := exists (select 1 from madzone.platform_admins a where a.player_id = actor and a.factor_id = factor for key share);
  if p_action in ('accept','decline') then
    select * into invite from madzone.city_admin_invites i where i.id = p_invite and i.player_id = actor and i.state = 'pending'
      and i.expires_at > statement_timestamp();
    if not found or not exists (select 1 from madzone.platform_admins a where a.player_id = invite.issued_by
      and madzone.verified_admin_factor(a.player_id, a.factor_id) for key share) then return 'invitation_unavailable'; end if;
    if p_action = 'accept' then
      insert into madzone.city_admins (city_slug, player_id, factor_id) values (city, actor, factor)
      on conflict (city_slug) do update set player_id = excluded.player_id, factor_id = excluded.factor_id, granted_at = now();
    end if;
    update madzone.city_admin_invites set state = case p_action when 'accept' then 'accepted' else 'declined' end where id = invite.id;
    player := actor;
  elsif p_action in ('invite','revoke_admin','cancel_invite') then
    if not owner then return 'forbidden'; end if;
    if p_action = 'invite' then
      select id into player from public.profiles where nickname = lower(btrim(p_nickname));
      if player is null or player = actor then return 'invalid_player'; end if;
      update madzone.city_admin_invites set state = case when expires_at <= now() then 'expired' else 'revoked' end
        where city_slug = city and state = 'pending';
      insert into madzone.city_admin_invites (city_slug, player_id, issued_by) values (city, player, actor);
    elsif p_action = 'revoke_admin' then
      delete from madzone.city_admins where city_slug = city returning player_id into player;
      if not found then return 'unchanged'; end if;
    else
      update madzone.city_admin_invites set state = 'revoked' where city_slug = city and state = 'pending'
        returning player_id into player;
      if not found then return 'unchanged'; end if;
    end if;
  else
    if not owner and not exists (select 1 from madzone.city_admins a where a.city_slug = city and a.player_id = actor
      and a.factor_id = factor for key share) then return 'forbidden'; end if;
    select id into player from public.profiles where nickname = lower(btrim(p_nickname));
    if player is null then return 'invalid_player'; end if;
    case p_action
      when 'grant_author' then
        insert into madzone.game_author_cities (city_slug, player_id) values (city, player) on conflict do nothing;
      when 'revoke_author' then
        delete from madzone.game_author_cities where city_slug = city and player_id = player;
      when 'grant_captain' then
        insert into madzone.team_creators (user_id, city_slug) values (player, city) on conflict do nothing;
      when 'revoke_captain' then
        delete from madzone.team_creators where user_id = player and city_slug = city;
      else
        perform 1 from madzone.games g where g.id = p_game and g.city_slug = city and g.published;
        if not found then return 'forbidden'; end if;
        perform 1 from madzone.game_routes g where g.game_id = p_game for update;
        if not found then return 'invalid'; end if;
        if p_action = 'grant_operator' then
          insert into madzone.game_operators (game_id, user_id) values (p_game, player) on conflict do nothing;
        else
          select c.phase into phase from madzone.game_clock(p_game, clock_timestamp()) c;
          if phase in ('active','paused') and not exists (
            select 1 from madzone.game_operators o where o.game_id = p_game and o.user_id <> player
          ) then return 'last_operator'; end if;
          delete from madzone.game_operators where game_id = p_game and user_id = player;
        end if;
    end case;
    if not found then return 'unchanged'; end if;
  end if;
  insert into madzone.admin_role_log (city_slug, actor_id, player_id, action, game_id)
    values (city, actor, player, p_action, case when p_action in ('grant_operator','revoke_operator') then p_game end);
  return 'ok';
end;
$$;

create function public.city_admin_workspace() returns jsonb language sql stable set search_path = ''
as $$ select madzone.city_admin_workspace(); $$;
create function public.change_city_access(action text, city text default null, nickname text default null,
  game uuid default null, invite uuid default null) returns text language sql set search_path = ''
as $$ select madzone.change_city_access(action, city, nickname, game, invite); $$;

revoke execute on function madzone.inherit_team_city(), madzone.verified_admin_factor(uuid, uuid),
  madzone.admin_mfa_factor(boolean), madzone.city_admin_workspace(), madzone.change_city_access(text, text, text, uuid, uuid),
  public.city_admin_workspace(), public.change_city_access(text, text, text, uuid, uuid) from public, anon, authenticated;
grant execute on function madzone.city_admin_workspace(), madzone.change_city_access(text, text, text, uuid, uuid),
  public.city_admin_workspace(), public.change_city_access(text, text, text, uuid, uuid) to authenticated;
