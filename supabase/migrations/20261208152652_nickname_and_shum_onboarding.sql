-- Reserve the nickname in the same transaction as the Auth user.
create function madzone.reserve_signup_nickname() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare nickname text := new.raw_app_meta_data ->> 'madzone_signup_nickname';
begin
  if tg_op = 'UPDATE' then
    if nickname is not distinct from (old.raw_app_meta_data ->> 'madzone_signup_nickname') then return new; end if;
  end if;
  if nickname is not null then
    if nickname !~ '^[a-z0-9_]{3,24}$' then raise exception 'invalid_nickname'; end if;
    insert into public.profiles(id, nickname) values (new.id, nickname) on conflict (id) do nothing;
  end if;
  return new;
end;
$$;
revoke execute on function madzone.reserve_signup_nickname() from public, anon, authenticated;
create trigger reserve_madzone_nickname after insert or update of raw_app_meta_data on auth.users
  for each row execute function madzone.reserve_signup_nickname();

create function public.password_login_target(p_nickname text) returns text
language sql stable security definer set search_path = ''
as $$
  select u.email
  from public.profiles p join auth.users u on u.id = p.id
  where lower(p.nickname) = p_nickname and u.encrypted_password <> '';
$$;

create function public.password_signup_available(p_nickname text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select not exists (select 1 from public.profiles p where lower(p.nickname) = p_nickname);
$$;

create table madzone.auth_request_limits (
  scope text not null,
  request_key text not null,
  window_start timestamptz not null default statement_timestamp(),
  attempts smallint not null default 1,
  primary key (scope, request_key)
);
alter table madzone.auth_request_limits enable row level security;
revoke all on madzone.auth_request_limits from public, anon, authenticated;

create function public.allow_auth_request(p_scope text, p_key text) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare max_attempts smallint;
begin
  max_attempts := case p_scope when 'signup' then 5 when 'login' then 30 when 'recovery' then 6 when 'target' then 1 end;
  if max_attempts is null or p_key is null or p_key !~ '^[a-f0-9]{64}$' then return false; end if;
  delete from madzone.auth_request_limits where window_start < statement_timestamp() - interval '1 day';
  insert into madzone.auth_request_limits as previous(scope, request_key) values (p_scope, p_key)
  on conflict (scope, request_key) do update set
    window_start = case when previous.window_start < statement_timestamp() - interval '15 minutes'
      then excluded.window_start else previous.window_start end,
    attempts = case when previous.window_start < statement_timestamp() - interval '15 minutes'
      then 1 else previous.attempts + 1 end
  where previous.window_start < statement_timestamp() - interval '15 minutes' or previous.attempts < max_attempts;
  return found;
end;
$$;

create function public.telegram_recovery_target(p_nickname text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('chat', c.chat_id::text, 'address', u.email)
  from public.profiles p
  join auth.users u on u.id = p.id
  join madzone.telegram_connections c on c.player_id = p.id and c.reachable
  where lower(p.nickname) = p_nickname and u.encrypted_password <> '' and u.email_confirmed_at is not null;
$$;

create table madzone.telegram_city_welcomes (
  player_id uuid not null references auth.users(id) on delete cascade,
  city_slug text not null references madzone.cities(slug),
  attempted_at timestamptz not null default statement_timestamp(),
  delivered_at timestamptz,
  primary key (player_id, city_slug)
);
alter table madzone.telegram_city_welcomes enable row level security;
revoke all on madzone.telegram_city_welcomes from public, anon, authenticated;

create function public.reserve_telegram_city_welcome(p_player uuid, p_cities text[]) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare target record;
begin
  select p.home_city as slug, ct.name, c.chat_id into target
  from public.profiles p join madzone.cities ct on ct.slug = p.home_city
  join madzone.telegram_connections c on c.player_id = p.id and c.reachable
  where p.id = p_player and p.nickname is not null and p.home_city = any(p_cities);
  if not found then return null; end if;
  insert into madzone.telegram_city_welcomes as previous(player_id, city_slug) values (p_player, target.slug)
  on conflict (player_id, city_slug) do update set attempted_at = excluded.attempted_at
    where previous.delivered_at is null and previous.attempted_at < statement_timestamp() - interval '1 minute';
  if not found then return null; end if;
  return jsonb_build_object('chat', target.chat_id::text, 'city', target.slug, 'name', target.name);
end;
$$;

create function public.finish_telegram_city_welcome(p_player uuid, p_city text) returns void
language sql security definer set search_path = ''
as $$
  update madzone.telegram_city_welcomes set delivered_at = statement_timestamp()
  where player_id = p_player and city_slug = p_city and delivered_at is null;
$$;

revoke execute on function public.password_login_target(text), public.password_signup_available(text), public.allow_auth_request(text, text),
  public.telegram_recovery_target(text), public.reserve_telegram_city_welcome(uuid, text[]),
  public.finish_telegram_city_welcome(uuid, text) from public, anon, authenticated;
grant execute on function public.password_login_target(text), public.password_signup_available(text), public.allow_auth_request(text, text),
  public.telegram_recovery_target(text), public.reserve_telegram_city_welcome(uuid, text[]),
  public.finish_telegram_city_welcome(uuid, text) to service_role;
