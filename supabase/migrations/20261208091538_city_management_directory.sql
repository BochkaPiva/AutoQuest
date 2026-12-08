create function madzone.add_managed_city(p_slug text, p_name text, p_time_zone text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  factor uuid := madzone.admin_mfa_factor(true);
begin
  perform madzone.require_player_profile();
  if factor is null then return 'mfa'; end if;
  if not exists (select 1 from madzone.platform_admins a
    where a.player_id = actor and a.factor_id = factor for key share) then return 'forbidden'; end if;
  if p_slug is null or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(p_slug) > 63
    or p_name is null or char_length(btrim(p_name)) not between 2 and 100
    or not exists (select 1 from pg_catalog.pg_timezone_names zone where zone.name = p_time_zone) then return 'invalid'; end if;
  insert into madzone.cities(slug, name, time_zone) values (p_slug, btrim(p_name), p_time_zone)
  on conflict (slug) do nothing;
  if found then
    insert into madzone.admin_role_log(city_slug, actor_id, action) values (p_slug, actor, 'create_city');
    return 'ok';
  end if;
  if exists (select 1 from madzone.cities c where c.slug = p_slug and c.name = btrim(p_name) and c.time_zone = p_time_zone)
    then return 'ok'; end if;
  return 'duplicate';
end;
$$;

create function public.add_managed_city(slug text, name text, time_zone text) returns text
language sql security invoker set search_path = ''
as $$ select madzone.add_managed_city(slug, name, time_zone); $$;

create function madzone.city_role_history(p_city text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  with authorized as (
    select madzone.admin_mfa_factor(false) as factor, (select auth.uid()) as viewer
  )
  select case when exists (
    select 1 from authorized a where a.factor is not null and (
      exists (select 1 from madzone.platform_admins owner where owner.player_id = a.viewer and owner.factor_id = a.factor)
      or exists (select 1 from madzone.city_admins admin where admin.city_slug = p_city
        and admin.player_id = a.viewer and admin.factor_id = a.factor))
  ) then coalesce((
    select jsonb_agg(to_jsonb(event) order by event.id desc) from (
      select log.id::text, log.created_at as at, log.action, actor.nickname as actor, player.nickname as player
      from madzone.admin_role_log log
      left join public.profiles actor on actor.id = log.actor_id
      left join public.profiles player on player.id = log.player_id
      where log.city_slug = p_city order by log.id desc limit 50
    ) event
  ), '[]'::jsonb) end;
$$;

create function public.city_role_history(city text) returns jsonb
language sql stable security invoker set search_path = ''
as $$ select madzone.city_role_history(city); $$;

revoke all on function madzone.add_managed_city(text,text,text), public.add_managed_city(text,text,text),
  madzone.city_role_history(text), public.city_role_history(text) from public, anon;
grant execute on function madzone.add_managed_city(text,text,text), public.add_managed_city(text,text,text),
  madzone.city_role_history(text), public.city_role_history(text) to authenticated;
