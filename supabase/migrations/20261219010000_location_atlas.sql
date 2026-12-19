-- The catalogue is working material. No anonymous or player access and no public table.
create function madzone.valid_location_input(p_data jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(
    jsonb_typeof(p_data) = 'object'
    and p_data - array['region','title','address','lat','lng','url','size','floors','bunker','description'] = '{}'::jsonb
    and jsonb_typeof(p_data->'region') = 'string' and (p_data->>'region') ~ '[^[:space:]]'
    and length(p_data->>'region') <= 120
    and jsonb_typeof(p_data->'title') = 'string' and (p_data->>'title') ~ '[^[:space:]]'
    and length(p_data->>'title') <= 100
    and jsonb_typeof(p_data->'address') = 'string' and length(p_data->>'address') <= 220
    and jsonb_typeof(p_data->'description') = 'string' and length(p_data->>'description') <= 4000
    and jsonb_typeof(p_data->'url') = 'string' and length(p_data->>'url') <= 2000
    and (p_data->>'url') ~* '^https://[^/?#@[:space:]\\]+([/?#][^[:space:]\\]*)?$'
    and jsonb_typeof(p_data->'bunker') = 'boolean'
    and (p_data->>'size') in ('small','medium','large')
    and (p_data->'floors' = 'null'::jsonb or
      (jsonb_typeof(p_data->'floors') = 'number' and (p_data->>'floors') ~ '^[1-9][0-9]{0,2}$'
        and (p_data->'floors') <= '200'::jsonb))
    and jsonb_typeof(p_data->'lat') = 'number' and (p_data->'lat') between '-90'::jsonb and '90'::jsonb
    and jsonb_typeof(p_data->'lng') = 'number' and (p_data->'lng') between '-180'::jsonb and '180'::jsonb,
    false);
$$;

create table madzone.locations (
  id uuid primary key,
  city_slug text not null references madzone.cities(slug),
  details jsonb not null check (madzone.valid_location_input(details)),
  revision integer not null default 1 check (revision > 0),
  updated_at timestamptz not null default statement_timestamp(),
  updated_by uuid references public.profiles(id) on delete set null,
  archived boolean not null default false
);
create index active_locations_by_city on madzone.locations(city_slug) where not archived;
create table madzone.location_history (
  location_id uuid not null references madzone.locations(id),
  revision integer not null,
  actor uuid references public.profiles(id) on delete set null,
  changed_at timestamptz not null,
  archived boolean not null,
  details jsonb not null,
  primary key (location_id, revision)
);
-- One clock per city. Polling an unchanged catalogue should not scan or aggregate its cards.
create table madzone.location_versions (
  city_slug text primary key references madzone.cities(slug),
  generation bigint not null
);
alter table madzone.locations enable row level security;
alter table madzone.location_history enable row level security;
alter table madzone.location_versions enable row level security;
revoke all on madzone.locations, madzone.location_history, madzone.location_versions from public, anon, authenticated;

create function madzone.location_card(p madzone.locations) returns jsonb
language sql stable set search_path = '' as $$
  select p.details || jsonb_build_object('id',p.id,'city',p.city_slug,'updatedAt',p.updated_at,'revision',p.revision);
$$;

create function public.location_catalog(known_version text default '') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  viewer uuid := auth.uid();
  factor uuid := madzone.admin_mfa_factor(false);
  owner_access boolean := madzone.is_platform_owner();
  allowed text[];
  cities jsonb;
  version text;
begin
  perform madzone.require_player_profile();
  -- Same active assignments as the builder. Exhausted quota allows reading, not a new game.
  with scope as (
    select c.slug,c.name,(owner_access or a.city_slug is not null) as manager,coalesce(v.generation,0) as gen
    from madzone.cities c
    left join madzone.city_admins a on a.city_slug=c.slug and a.player_id=viewer
      and a.factor_id=factor and madzone.assignment_active(a.expires_at)
    left join madzone.game_author_cities g on g.city_slug=c.slug and g.player_id=viewer
      and madzone.assignment_active(g.expires_at)
    left join madzone.location_versions v on v.city_slug=c.slug
    where owner_access or a.city_slug is not null or g.city_slug is not null
  )
  select array_agg(slug),
    jsonb_agg(jsonb_build_object('slug',slug,'name',name,'canManage',manager) order by name,slug),
    md5(viewer::text || jsonb_agg(to_jsonb(scope) order by slug)::text)
  into allowed,cities,version from scope;
  if allowed is null then raise insufficient_privilege; end if;
  if version=known_version then return jsonb_build_object('version',version); end if;
  return jsonb_build_object('version',version,'cities',cities,'locations',coalesce((
    select jsonb_agg(madzone.location_card(l) order by l.updated_at desc,l.id)
    from madzone.locations l where l.city_slug=any(allowed) and not l.archived
  ),'[]'::jsonb));
end $$;

create function public.change_location(action text, location_id uuid, expected_revision integer, payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  viewer uuid := auth.uid();
  saving boolean := action='save';
  item madzone.locations;
  target text;
begin
  perform madzone.require_player_profile();
  if location_id is null or expected_revision is null or expected_revision not between 0 and 2147483646
    or action is null or action not in ('save','archive') or (not saving and expected_revision=0)
    then raise invalid_parameter_value; end if;
  if saving then
    if jsonb_typeof(payload->'city') is distinct from 'string' or not madzone.valid_location_input(payload-'city')
      then raise invalid_parameter_value; end if;
    target := payload->>'city';
  else
    select l.city_slug into target from madzone.locations l where l.id=location_id;
  end if;
  if not exists (select 1 from madzone.cities c where c.slug=target)
    or not (madzone.is_platform_owner() or madzone.is_city_game_reviewer(target))
    then raise insufficient_privilege; end if;
  -- Serialize two simultaneous first saves of a client-generated UUID, including retries.
  if expected_revision=0 then
    insert into madzone.locations(id,city_slug,details,updated_by)
      values(location_id,target,payload-'city',viewer) on conflict (id) do nothing returning * into item;
  end if;
  if item.id is null then
    select * into item from madzone.locations l where l.id=location_id and l.city_slug=target for update;
    if not found then raise exception 'location_conflict'; end if;
    if item.revision=expected_revision+1 and item.updated_by=viewer then
      if saving and not item.archived and item.details=payload-'city' then
        return jsonb_build_object('location',madzone.location_card(item));
      elsif not saving and item.archived then
        return jsonb_build_object('archived',item.id);
      end if;
    end if;
    if item.archived or item.revision<>expected_revision then raise exception 'location_conflict'; end if;
    update madzone.locations l set details=case when saving then payload-'city' else l.details end,
      archived=not saving, updated_by=viewer, updated_at=clock_timestamp(), revision=l.revision+1
      where l.id=location_id returning * into item;
  end if;
  insert into madzone.location_history(location_id,revision,actor,changed_at,archived,details)
    values(item.id,item.revision,viewer,item.updated_at,item.archived,item.details);
  insert into madzone.location_versions as v(city_slug,generation) values(target,1)
    on conflict(city_slug) do update set generation=v.generation+1;
  if not saving then return jsonb_build_object('archived',item.id); end if;
  return jsonb_build_object('location',madzone.location_card(item));
end $$;

revoke all on function madzone.valid_location_input(jsonb), madzone.location_card(madzone.locations),
  public.location_catalog(text), public.change_location(text,uuid,integer,jsonb) from public, anon, authenticated;
grant execute on function public.location_catalog(text), public.change_location(text,uuid,integer,jsonb) to authenticated;
