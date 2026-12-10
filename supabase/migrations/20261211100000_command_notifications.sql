create table madzone.notice_preferences (
  player_id uuid primary key references public.profiles(id) on delete cascade,
  editorial boolean not null default true,
  telegram boolean not null default false,
  changed_at timestamptz not null default statement_timestamp()
);

create table madzone.notice_push_preferences (
  device_id uuid primary key references madzone.game_push_devices(id) on delete cascade,
  player_id uuid not null references public.profiles(id) on delete cascade,
  enabled_at timestamptz not null default statement_timestamp()
);

alter table madzone.game_push_preferences add column enabled_at timestamptz not null default statement_timestamp();

create table madzone.command_notices (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  session_id uuid not null,
  scope text not null check (scope in ('platform','city','game_roster','game_active','game_finished')),
  city_slug text references madzone.cities(slug),
  game_id uuid references madzone.games(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 80),
  body text not null check (char_length(body) between 3 and 800),
  push boolean not null,
  telegram boolean not null,
  preview jsonb not null,
  created_at timestamptz not null default statement_timestamp(),
  sent_at timestamptz,
  check ((scope = 'platform') = (city_slug is null)),
  check (scope in ('platform','city') or game_id is not null)
);
create index command_notices_city_date on madzone.command_notices (city_slug, sent_at desc) where sent_at is not null;
create index command_notices_draft_expiry on madzone.command_notices (created_at) where sent_at is null;

create table madzone.notice_receipts (
  notice_id uuid references madzone.command_notices(id) on delete cascade,
  player_id uuid references public.profiles(id) on delete cascade,
  read_at timestamptz,
  primary key (notice_id, player_id)
);
create index notice_receipts_player on madzone.notice_receipts (player_id, notice_id);

create table madzone.notice_delivery_jobs (
  id uuid primary key default gen_random_uuid(),
  notice_id uuid not null,
  player_id uuid not null,
  channel text not null check (channel in ('push','telegram')),
  device_id uuid references madzone.game_push_devices(id) on delete cascade,
  address text not null,
  due_at timestamptz not null,
  expires_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending','sending','sent','failed','expired','cancelled','uncertain')),
  attempts smallint not null default 0,
  lease_id uuid,
  lease_until timestamptz,
  check ((channel = 'push') = (device_id is not null)),
  foreign key (notice_id, player_id) references madzone.notice_receipts(notice_id, player_id) on delete cascade,
  unique nulls not distinct (notice_id, player_id, channel, device_id)
);
create index notice_delivery_due on madzone.notice_delivery_jobs (channel, due_at, id) where status = 'pending';
create index notice_delivery_lease on madzone.notice_delivery_jobs (lease_until) where status = 'sending';
create index notice_delivery_device on madzone.notice_delivery_jobs (device_id) where device_id is not null;

alter table madzone.notice_preferences enable row level security;
alter table madzone.notice_push_preferences enable row level security;
alter table madzone.command_notices enable row level security;
alter table madzone.notice_receipts enable row level security;
alter table madzone.notice_delivery_jobs enable row level security;
revoke all on madzone.notice_preferences, madzone.notice_push_preferences, madzone.command_notices,
  madzone.notice_receipts, madzone.notice_delivery_jobs from public, anon, authenticated;

create function madzone.notice_path(n madzone.command_notices) returns text
language sql immutable set search_path = '' as $$
  select case when n.game_id is null then '/games'
    when n.scope = 'game_active' then '/games/' || n.game_id || '/room'
    else '/games/' || n.game_id end;
$$;

create function madzone.command_notice_audience(target madzone.command_notices, p_player uuid default null)
returns table (player_id uuid, time_zone text)
language sql stable set search_path = '' as $$
  select p.id, c.time_zone
  from public.profiles p
  join madzone.cities c on c.slug = p.home_city
  left join madzone.notice_preferences prefs on prefs.player_id = p.id
  where target.scope in ('platform','city') and p.nickname is not null
    and (p_player is null or p.id = p_player)
    and (target.scope = 'platform' or p.home_city = target.city_slug)
    and coalesce(prefs.editorial, true)
    and not exists (select 1 from madzone.player_restrictions r where r.player_id = p.id)
  union all
  select s.player_id, c.time_zone
  from madzone.game_starters s
  join madzone.games g on g.id = s.game_id and g.published and g.moderated_at is null
  join madzone.cities c on c.slug = g.city_slug
  join public.profiles p on p.id = s.player_id and p.home_city is not null and p.nickname is not null
  left join madzone.room_progress progress on progress.game_id = s.game_id and progress.team_id = s.team_id
  where s.game_id = target.game_id and target.scope in ('game_roster','game_active','game_finished')
    and (p_player is null or s.player_id = p_player)
    and (target.scope = 'game_roster' or target.scope = 'game_active' and progress.finished_at is null
      and exists (select 1 from madzone.game_clock(g.id, statement_timestamp()) clock where clock.phase in ('active','paused'))
      or target.scope = 'game_finished' and progress.finished_at is not null)
    and not exists (select 1 from madzone.player_restrictions r where r.player_id = p.id)
    and not exists (select 1 from madzone.game_disqualifications d where d.game_id = s.game_id and d.team_id = s.team_id);
$$;

create function madzone.command_notice_targets(target madzone.command_notices)
returns table (player_id uuid, time_zone text, channel text, device_id uuid, address text)
language sql stable set search_path = '' as $$
  with recipients as materialized (select * from madzone.command_notice_audience(target))
  select r.player_id, r.time_zone, 'inbox', null::uuid, null::text from recipients r
  union all
  select r.player_id, r.time_zone, 'push', d.id, d.endpoint
  from recipients r join madzone.game_push_devices d on d.player_id = r.player_id
  where target.push and case when target.scope in ('platform','city') then
    exists (select 1 from madzone.notice_push_preferences p where p.device_id = d.id and p.player_id = r.player_id)
  else exists (select 1 from madzone.game_push_preferences p
    where p.device_id = d.id and p.player_id = r.player_id and p.game_id = target.game_id) end
  union all
  select r.player_id, r.time_zone, 'telegram', null::uuid, c.chat_id::text
  from recipients r join madzone.telegram_connections c on c.player_id = r.player_id and c.reachable
  where target.telegram and case when target.scope in ('platform','city') then
    exists (select 1 from madzone.notice_preferences p where p.player_id = r.player_id and p.telegram)
  else exists (select 1 from madzone.game_telegram_preferences p
    where p.game_id = target.game_id and p.player_id = r.player_id and p.enabled) end;
$$;

create function madzone.notice_due(p_zone text, p_at timestamptz) returns timestamptz
language sql stable set search_path = '' as $$
  select case when (p_at at time zone p_zone)::time >= time '22:00'
    then ((p_at at time zone p_zone)::date + 1 + time '09:00') at time zone p_zone
    when (p_at at time zone p_zone)::time < time '09:00'
    then ((p_at at time zone p_zone)::date + time '09:00') at time zone p_zone
    else p_at end;
$$;

create function public.command_notice_workspace() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  owner boolean := madzone.is_platform_owner();
begin
  perform madzone.require_player_profile();
  if not owner and not exists (select 1 from madzone.city_admins a
    where a.player_id = (select auth.uid()) and madzone.is_city_game_reviewer(a.city_slug)) then
    raise exception 'notice_forbidden' using errcode = '42501';
  end if;
  return jsonb_build_object('owner', owner, 'fresh', madzone.admin_mfa_factor(true) is not null,
    'cities', (select coalesce(jsonb_agg(jsonb_build_object('slug', c.slug, 'name', c.name) order by c.name), '[]'::jsonb)
      from madzone.cities c where owner or madzone.is_city_game_reviewer(c.slug)),
    'games', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'title', g.title, 'city', g.city_slug,
      'startsAt', g.starts_at, 'phase', (select clock.phase from madzone.game_clock(g.id, statement_timestamp()) clock))
      order by g.starts_at desc), '[]'::jsonb) from (
      select * from madzone.games g where g.published and g.moderated_at is null
        and (owner or madzone.is_city_game_reviewer(g.city_slug))
      order by g.starts_at desc limit 200
    ) g),
    'history', (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'title', n.title, 'scope', n.scope,
      'city', c.name, 'game', g.title, 'sentAt', n.sent_at, 'counts', n.preview - 'fingerprint',
      'delivery', (select coalesce(jsonb_object_agg(d.status, d.total), '{}'::jsonb) from (
        select job.status, count(*) as total from madzone.notice_delivery_jobs job where job.notice_id = n.id group by job.status
      ) d)) order by n.sent_at desc), '[]'::jsonb) from (
      select * from madzone.command_notices n where n.sent_at is not null
      and (owner or madzone.is_city_game_reviewer(n.city_slug))
      order by n.sent_at desc limit 30
    ) n left join madzone.cities c on c.slug = n.city_slug left join madzone.games g on g.id = n.game_id));
end;
$$;

create function public.preview_command_notice(p_scope text, p_city text default null, p_game uuid default null,
  p_title text default '', p_body text default '', p_push boolean default false, p_telegram boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  target madzone.command_notices;
  game_city text;
begin
  perform madzone.require_player_profile();
  if p_scope is null or p_scope not in ('platform','city','game_roster','game_active','game_finished') then
    return jsonb_build_object('result','format'); end if;
  if (p_scope = 'platform' and not madzone.is_platform_owner()) or
    (p_scope <> 'platform' and not coalesce(madzone.is_platform_owner() or madzone.is_city_game_reviewer(p_city),false)) then
    raise exception 'notice_forbidden' using errcode = '42501';
  end if;
  if p_title is null or p_body is null or char_length(btrim(p_title)) not between 3 and 80 or char_length(btrim(p_body)) not between 3 and 800
    or p_title ~ '[[:cntrl:]]' or regexp_replace(p_body, E'[\t\n\r]', '', 'g') ~ '[[:cntrl:]]'
    or p_scope = 'platform' and (p_city is not null or p_game is not null)
    or p_scope <> 'platform' and not exists (select 1 from madzone.cities c where c.slug = p_city)
    or p_scope not in ('platform','city') and p_game is null then
    return jsonb_build_object('result','format');
  end if;
  if p_game is not null then
    select g.city_slug into game_city from madzone.games g where g.id = p_game and g.published and g.moderated_at is null;
    if game_city is null or game_city is distinct from p_city then return jsonb_build_object('result','format'); end if;
  end if;
  target.actor_id := (select auth.uid());
  target.scope := p_scope;
  target.city_slug := p_city;
  target.game_id := p_game;
  target.push := coalesce(p_push, false);
  target.telegram := coalesce(p_telegram, false);
  select jsonb_build_object('inbox', count(*) filter (where t.channel = 'inbox'),
    'push', count(*) filter (where t.channel = 'push'), 'telegram', count(*) filter (where t.channel = 'telegram'),
    'deferred', count(*) filter (where t.channel <> 'inbox' and p_scope in ('platform','city')
      and madzone.notice_due(t.time_zone, statement_timestamp()) <> statement_timestamp()),
    'fingerprint', md5(coalesce(string_agg(concat_ws('/', t.player_id, t.channel, t.device_id, t.address, t.time_zone), ','
      order by t.player_id, t.channel, t.device_id), '')))
  into target.preview from madzone.command_notice_targets(target) t;

  if (target.preview->>'inbox')::integer = 0 then return jsonb_build_object('result','empty'); end if;
  delete from madzone.command_notices n where n.actor_id = target.actor_id and n.sent_at is null
    and n.created_at < statement_timestamp() - interval '20 minutes';
  insert into madzone.command_notices (actor_id, session_id, scope, city_slug, game_id, title, body, push, telegram, preview)
  values (target.actor_id, (auth.jwt()->>'session_id')::uuid, target.scope, target.city_slug,
    target.game_id, btrim(p_title), btrim(p_body), target.push, target.telegram, target.preview) returning id into target.id;
  return jsonb_build_object('result','ready','id',target.id,'counts',target.preview - 'fingerprint');
end;
$$;

create function public.send_command_notice(notice uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  factor uuid := madzone.admin_mfa_factor(true);
  target madzone.command_notices;
  inserted bigint;
  at_time timestamptz := statement_timestamp();
begin
  perform madzone.require_player_profile();
  select n.* into target from madzone.command_notices n where n.id = notice and n.actor_id = actor
    and n.session_id = (auth.jwt()->>'session_id')::uuid for update;
  if not found then return jsonb_build_object('result','expired'); end if;
  if factor is null then return jsonb_build_object('result','mfa'); end if;
  perform 1 from madzone.platform_admins a where a.player_id = actor and a.factor_id = factor
    and madzone.assignment_active(a.expires_at) for share;
  if not found then
    perform 1 from madzone.city_admins a where a.player_id = actor and a.factor_id = factor
      and a.city_slug = target.city_slug and madzone.assignment_active(a.expires_at) for share;
    if not found then return jsonb_build_object('result','forbidden'); end if;
  end if;
  if target.sent_at is not null then return jsonb_build_object('result','sent','counts',target.preview - 'fingerprint'); end if;
  if target.created_at < at_time - interval '10 minutes' then return jsonb_build_object('result','expired'); end if;
  if target.game_id is not null and not exists (select 1 from madzone.games g where g.id = target.game_id
    and g.city_slug = target.city_slug and g.published and g.moderated_at is null) then
    return jsonb_build_object('result','changed');
  end if;

  with targets as materialized (select * from madzone.command_notice_targets(target)),
    confirmed as (select count(*) filter (where t.channel <> 'inbox' and target.scope in ('platform','city')
      and madzone.notice_due(t.time_zone, at_time) <> at_time) as deferred
      from targets t having md5(coalesce(string_agg(concat_ws('/', t.player_id, t.channel, t.device_id, t.address, t.time_zone), ','
        order by t.player_id, t.channel, t.device_id), '')) = target.preview->>'fingerprint'),
    inbox as (
      insert into madzone.notice_receipts (notice_id, player_id)
      select target.id, t.player_id from targets t cross join confirmed where t.channel = 'inbox'
        and confirmed.deferred = (target.preview->>'deferred')::bigint
      returning player_id
    ), jobs as (
      insert into madzone.notice_delivery_jobs (notice_id, player_id, channel, device_id, address, due_at, expires_at)
      select target.id, t.player_id, t.channel, t.device_id, t.address,
        case when target.scope in ('platform','city') then madzone.notice_due(t.time_zone, at_time) else at_time end,
        at_time + case when target.scope in ('platform','city') then interval '24 hours' else interval '15 minutes' end
      from targets t join inbox i on i.player_id = t.player_id where t.channel <> 'inbox'
    )
    select count(*) into inserted from inbox;

  if inserted = 0 then return jsonb_build_object('result','changed'); end if;
  update madzone.command_notices n set sent_at = at_time where n.id = target.id;
  return jsonb_build_object('result','sent','counts',target.preview - 'fingerprint');
end;
$$;

create function public.player_notice_feed() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform madzone.require_player_profile();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'title', n.title, 'body', n.body, 'path', madzone.notice_path(n),
    'sentAt', n.sent_at, 'read', r.read_at is not null, 'scope', n.scope) order by n.sent_at desc, n.id), '[]'::jsonb) from (
      select n.id, n.sent_at from madzone.notice_receipts r join madzone.command_notices n on n.id = r.notice_id
      where r.player_id = (select auth.uid()) and n.sent_at is not null
      order by n.sent_at desc, n.id limit 100
    ) recent
    join madzone.command_notices n on n.id = recent.id
    join madzone.notice_receipts r on r.notice_id = recent.id and r.player_id = (select auth.uid())
    where (n.scope in ('platform','city') and coalesce((select p.editorial from madzone.notice_preferences p where p.player_id = r.player_id), true)
      or n.scope not in ('platform','city') and exists (
        select 1 from madzone.game_starters s where s.game_id = n.game_id and s.player_id = r.player_id
          and not exists (select 1 from madzone.game_disqualifications d where d.game_id = s.game_id and d.team_id = s.team_id)))
      and (n.game_id is null or exists (select 1 from madzone.games g where g.id = n.game_id and g.published and g.moderated_at is null)));
end;
$$;

create function public.mark_player_notice_read(notice uuid) returns void
language sql security definer set search_path = '' as $$
  update madzone.notice_receipts r set read_at = coalesce(r.read_at, statement_timestamp())
  where r.notice_id = notice and r.player_id = (select auth.uid());
$$;

create function public.player_notice_preferences(device uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('editorial', coalesce(p.editorial, true), 'telegram', coalesce(p.telegram, false),
    'telegramConnected', exists (select 1 from madzone.telegram_connections c where c.player_id = player.id and c.reachable),
    'push', exists (select 1 from madzone.notice_push_preferences n
      join madzone.game_push_devices d on d.id = n.device_id where d.id = device and d.player_id = player.id and n.player_id = player.id))
  from (select auth.uid() as id) player left join madzone.notice_preferences p on p.player_id = player.id
  where player.id is not null;
$$;

create function public.set_player_notice_preference(channel text, enabled boolean, device uuid default null,
  subscription_url text default null, subscription_key text default null, subscription_auth text default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare player uuid := (select auth.uid());
begin
  perform madzone.require_player_profile();
  if channel is null or enabled is null then return false; end if;
  if channel = 'editorial' then
    insert into madzone.notice_preferences as p (player_id, editorial) values (player, enabled)
    on conflict (player_id) do update set editorial = excluded.editorial, changed_at = statement_timestamp()
    where p.editorial is distinct from excluded.editorial;
  elsif channel = 'telegram' then
    if enabled and not exists (select 1 from madzone.telegram_connections c where c.player_id = player and c.reachable) then
      return false;
    end if;
    insert into madzone.notice_preferences as p (player_id, telegram) values (player, enabled)
    on conflict (player_id) do update set telegram = excluded.telegram, changed_at = statement_timestamp()
    where p.telegram is distinct from excluded.telegram;
  elsif channel = 'push' and device is not null then
    if not enabled then
      delete from madzone.notice_push_preferences p using madzone.game_push_devices d
      where p.device_id = d.id and d.id = device and d.player_id = player;
      return true;
    end if;
    if subscription_url is null or subscription_key is null or subscription_auth is null then return false; end if;
    insert into madzone.game_push_devices as d (id, player_id, endpoint, p256dh, auth_secret)
    values (device, player, subscription_url, subscription_key, subscription_auth)
    on conflict (id) do update set player_id = excluded.player_id, endpoint = excluded.endpoint,
      p256dh = excluded.p256dh, auth_secret = excluded.auth_secret
    where d.player_id = excluded.player_id or d.endpoint = excluded.endpoint;
    if not found then return false; end if;
    delete from madzone.game_push_preferences p where p.device_id = device and p.player_id <> player;
    insert into madzone.notice_push_preferences as p (device_id, player_id) values (device, player)
    on conflict (device_id) do update set player_id = excluded.player_id, enabled_at = statement_timestamp()
    where p.player_id is distinct from excluded.player_id;
  else return false;
  end if;
  return true;
exception when unique_violation or check_violation then
  return false;
end;
$$;

create function madzone.notice_job_allowed(job madzone.notice_delivery_jobs, target madzone.command_notices) returns boolean
language sql stable set search_path = '' as $$
  select target.sent_at is not null and job.expires_at > statement_timestamp()
    and (target.game_id is null or exists (select 1 from madzone.games g where g.id = target.game_id and g.published and g.moderated_at is null))
    and exists (select 1 from madzone.command_notice_audience(target, job.player_id))
    and case when job.channel = 'telegram' then
      exists (select 1 from madzone.telegram_connections c where c.player_id = job.player_id and c.chat_id::text = job.address and c.reachable)
      and case when target.scope in ('platform','city') then
        exists (select 1 from madzone.notice_preferences p where p.player_id = job.player_id and p.telegram and p.changed_at <= target.sent_at)
      else exists (select 1 from madzone.game_telegram_preferences p
        where p.game_id = target.game_id and p.player_id = job.player_id and p.enabled and p.updated_at <= target.sent_at) end
    else exists (select 1 from madzone.game_push_devices d where d.id = job.device_id and d.player_id = job.player_id and d.endpoint = job.address)
      and case when target.scope in ('platform','city') then
        exists (select 1 from madzone.notice_push_preferences p where p.device_id = job.device_id
          and p.player_id = job.player_id and p.enabled_at <= target.sent_at)
      else exists (select 1 from madzone.game_push_preferences p
        where p.device_id = job.device_id and p.player_id = job.player_id and p.game_id = target.game_id and p.enabled_at <= target.sent_at) end
    end;
$$;

create function public.claim_command_notice_jobs(p_channel text, p_size integer default 12) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  if p_channel not in ('push','telegram') then return '[]'::jsonb; end if;
  update madzone.notice_delivery_jobs j set status = case when j.channel = 'telegram' then 'uncertain'
      when j.attempts >= 4 then 'failed' else 'pending' end, lease_id = null, lease_until = null,
      address = case when j.channel = 'telegram' or j.attempts >= 4 then '' else j.address end
    where j.channel = p_channel and j.status = 'sending' and j.lease_until <= statement_timestamp();
  update madzone.notice_delivery_jobs j set status = 'expired', address = ''
    where j.channel = p_channel and j.status = 'pending' and j.expires_at <= statement_timestamp();

  with eligible as (
    select j.id from madzone.notice_delivery_jobs j
    where j.channel = p_channel and j.status = 'pending' and j.due_at <= statement_timestamp()
    order by j.due_at, j.id limit greatest(1, least(coalesce(p_size, 12), 20)) for update skip locked
  ), claimed as (
    update madzone.notice_delivery_jobs j set status = 'sending', attempts = j.attempts + 1,
      lease_id = gen_random_uuid(), lease_until = statement_timestamp() + interval '1 minute'
    from eligible where j.id = eligible.id returning j.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', j.id, 'lease', j.lease_id,
    'expires', extract(epoch from j.expires_at)::bigint,
    'title', case when n.scope in ('platform','city') then n.title else 'Сообщение Командования' end,
    'body', case when n.scope in ('platform','city') then n.body else 'Открой игру, чтобы прочитать сообщение.' end,
    'path', case when n.scope in ('game_roster','game_active','game_finished') then '/account/notifications'
      else madzone.notice_path(n) end,
    'chat', case when j.channel = 'telegram' then j.address end,
    'subscription', case when j.channel = 'push' and d.endpoint = j.address then
      jsonb_build_object('endpoint', d.endpoint, 'keys', jsonb_build_object('p256dh', d.p256dh, 'auth', d.auth_secret)) end
  )), '[]'::jsonb) into result from claimed j join madzone.command_notices n on n.id = j.notice_id
  left join madzone.game_push_devices d on d.id = j.device_id;
  return result;
end;
$$;

create function public.can_send_command_notice_job(p_id uuid, p_lease uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from madzone.notice_delivery_jobs j join madzone.command_notices n on n.id = j.notice_id
    where j.id = p_id and j.lease_id = p_lease and j.status = 'sending' and j.lease_until > statement_timestamp()
    and madzone.notice_job_allowed(j, n));
$$;

create function public.finish_command_notice_job(p_id uuid, p_lease uuid, p_status text, p_delay integer default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_status = 'gone' then
    delete from madzone.game_push_devices d using madzone.notice_delivery_jobs j
    where j.id = p_id and j.lease_id = p_lease and j.status = 'sending' and j.device_id = d.id and d.endpoint = j.address;
  end if;
  update madzone.notice_delivery_jobs j set status = case when p_status = 'retry' and j.attempts < 4 then 'pending'
    when p_status in ('retry','gone') then 'failed' else p_status end, lease_id = null, lease_until = null,
    address = case when p_status = 'retry' and j.attempts < 4 then j.address else '' end,
    due_at = statement_timestamp() + make_interval(secs => greatest(30, least(coalesce(p_delay, 30 * j.attempts), 3600)))
  where j.id = p_id and j.lease_id = p_lease and j.status = 'sending'
    and p_status in ('sent','failed','retry','gone','cancelled','uncertain');
end;
$$;

revoke execute on function madzone.notice_path(madzone.command_notices),
  madzone.command_notice_audience(madzone.command_notices,uuid), madzone.command_notice_targets(madzone.command_notices),
  madzone.notice_due(text,timestamptz), madzone.notice_job_allowed(madzone.notice_delivery_jobs,madzone.command_notices),
  public.command_notice_workspace(), public.preview_command_notice(text,text,uuid,text,text,boolean,boolean),
  public.send_command_notice(uuid), public.player_notice_feed(), public.mark_player_notice_read(uuid),
  public.player_notice_preferences(uuid), public.set_player_notice_preference(text,boolean,uuid,text,text,text),
  public.claim_command_notice_jobs(text,integer), public.can_send_command_notice_job(uuid,uuid),
  public.finish_command_notice_job(uuid,uuid,text,integer) from public, anon, authenticated;
grant execute on function public.command_notice_workspace(), public.preview_command_notice(text,text,uuid,text,text,boolean,boolean),
  public.send_command_notice(uuid), public.player_notice_feed(), public.mark_player_notice_read(uuid),
  public.player_notice_preferences(uuid), public.set_player_notice_preference(text,boolean,uuid,text,text,text) to authenticated;
grant execute on function public.claim_command_notice_jobs(text,integer), public.can_send_command_notice_job(uuid,uuid),
  public.finish_command_notice_job(uuid,uuid,text,integer) to service_role;
