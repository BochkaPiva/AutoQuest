-- Review events share receipts and provider leases with campaigns. A submitted game
-- is deleted on return, so keep the draft as the stable reference across revisions.
alter table madzone.command_notices
  drop constraint command_notices_scope_check,
  drop constraint command_notices_check1,
  alter column session_id drop not null,
  add column draft_id uuid references madzone.game_drafts(id) on delete cascade,
  add column review_version integer,
  add column review_event text,
  add constraint command_notices_scope_check check (
    scope in ('platform','city','game_roster','game_active','game_finished','game_review')),
  add constraint command_notices_game_check check (scope in ('platform','city','game_review') or game_id is not null),
  add constraint command_notices_review_check check (case when scope = 'game_review' then
      draft_id is not null and review_version is not null and review_event is not null
      and review_event in ('submitted','resubmitted','changes_requested','rejected','approved')
      and (game_id is not null) = (review_event = 'approved')
      and session_id is null and sent_at is not null
    else draft_id is null and review_version is null and review_event is null and session_id is not null end);
create unique index game_review_notice_once on madzone.command_notices(draft_id, review_version, review_event)
  where scope = 'game_review';
alter table madzone.notice_receipts add column dismissed_at timestamptz;

-- An editorial toggle must not cancel a pending review alert. Keep a separate
-- consent timestamp so disabling and re-enabling Telegram cannot revive a job.
alter table madzone.notice_preferences add column telegram_changed_at timestamptz not null default statement_timestamp();
create function madzone.track_notice_telegram_consent() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.telegram_changed_at := statement_timestamp();
  return new;
end;
$$;
create trigger track_notice_telegram_consent before update of telegram on madzone.notice_preferences
for each row when (new.telegram is distinct from old.telegram) execute function madzone.track_notice_telegram_consent();

-- Workers have no user session. Check the actual assignment, its lifetime and
-- verified factor here, then require the viewer's own AAL2 session in the feed.
create function madzone.review_notice_audience(target madzone.command_notices, p_player uuid default null)
returns table (player_id uuid)
language sql stable set search_path = '' as $$
  with draft as (
    select d.author_id, d.city_slug, d.version, d.review_state from madzone.game_drafts d
    where d.id = target.draft_id and d.moderated_at is null and d.city_slug = target.city_slug
  ), admins as (
    select a.player_id from madzone.platform_admins a
    where (p_player is null or p_player = a.player_id)
      and madzone.assignment_active(a.expires_at) and madzone.verified_admin_factor(a.player_id, a.factor_id)
    union
    select a.player_id from madzone.city_admins a
    where (p_player is null or p_player = a.player_id)
      and a.city_slug = target.city_slug and madzone.assignment_active(a.expires_at)
      and madzone.verified_admin_factor(a.player_id, a.factor_id)
  ), audience as (
    select a.player_id from admins a cross join draft d
    where target.review_event in ('submitted','resubmitted') and d.review_state = 'pending'
      and d.version = target.review_version
    union all
    select d.author_id from draft d
    where target.review_event in ('changes_requested','rejected','approved')
      and (exists (select 1 from admins a where a.player_id = d.author_id)
        or exists (select 1 from madzone.game_author_cities a where a.player_id = d.author_id
          and a.city_slug = d.city_slug and madzone.assignment_active(a.expires_at)))
  )
  select p.id from audience a join public.profiles p on p.id = a.player_id
  where (p_player is null or p.id = p_player) and p.nickname is not null and p.home_city is not null
    and not exists (select 1 from madzone.player_restrictions r where r.player_id = p.id);
$$;

create function madzone.record_review_notice(d madzone.game_drafts, event text, backfill boolean default false)
returns void language plpgsql set search_path = '' as $$
declare
  target madzone.command_notices;
  sent timestamptz := case when backfill then d.updated_at else statement_timestamp() end;
begin
  insert into madzone.command_notices(scope, city_slug, game_id, draft_id, review_version, review_event,
    title, body, push, telegram, preview, sent_at)
  select 'game_review', d.city_slug, case when event = 'approved' then d.game_id end, d.id, d.version, event,
    case event
      when 'submitted' then 'Игра на согласовании'
      when 'resubmitted' then 'Игра повторно на согласовании'
      when 'changes_requested' then 'Игру вернули на доработку'
      when 'rejected' then 'Игру отклонили'
      when 'approved' then 'Игра опубликована'
    end,
    concat(c.name, ' · ', d.payload->>'title',
      case when event in ('changes_requested','rejected') then E'\n' || d.review_note end),
    not backfill, not backfill, '{}', sent
  from madzone.cities c where c.slug = d.city_slug
  on conflict (draft_id, review_version, review_event) where scope = 'game_review' do nothing
  returning * into target;
  if not found then return; end if;

  with recipients as (
    insert into madzone.notice_receipts(notice_id, player_id, read_at)
    select target.id, a.player_id, case when r.player_id is not null then sent end
    from madzone.review_notice_audience(target) a
    left join madzone.game_review_reads r on backfill and r.draft_id = d.id
      and r.version = d.version and r.player_id = a.player_id
    returning player_id
  )
  insert into madzone.notice_delivery_jobs(notice_id, player_id, channel, device_id, address, due_at, expires_at)
  select target.id, r.player_id, 'push', device.id, device.endpoint, sent, sent + interval '24 hours'
  from recipients r join madzone.notice_push_preferences p on p.player_id = r.player_id
  join madzone.game_push_devices device on device.id = p.device_id and device.player_id = r.player_id
  where target.push
  union all
  select target.id, r.player_id, 'telegram', null, c.chat_id::text, sent, sent + interval '24 hours'
  from recipients r join madzone.notice_preferences p on p.player_id = r.player_id and p.telegram
  join madzone.telegram_connections c on c.player_id = r.player_id and c.reachable
  where target.telegram;
end;
$$;

create function madzone.notify_game_review() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform madzone.record_review_notice(new, case
    when new.review_state <> 'pending' then new.review_state
    when old.review_state = 'changes_requested' then 'resubmitted'
    else 'submitted' end);
  return new;
end;
$$;
create trigger notify_game_review after update of review_state on madzone.game_drafts
for each row when (new.review_state is not null and new.review_state is distinct from old.review_state
  and new.moderated_at is null) execute function madzone.notify_game_review();

-- Preserve pending work and its read state, never send a historic external alert.
do $$
begin
  perform madzone.record_review_notice(d, 'submitted', true) from madzone.game_drafts d
  where d.review_state = 'pending' and d.moderated_at is null;
end;
$$;

-- A replacement reviewer inherits the inbox for pending drafts without replaying
-- notifications to their external devices.
create function madzone.inherit_review_inbox() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into madzone.notice_receipts(notice_id, player_id)
  select n.id, new.player_id from madzone.command_notices n
  join madzone.game_drafts d on d.id = n.draft_id and d.version = n.review_version
  where n.scope = 'game_review' and n.review_event in ('submitted','resubmitted')
    and d.review_state = 'pending' and d.moderated_at is null
    and exists (select 1 from madzone.review_notice_audience(n, new.player_id))
  on conflict do nothing;
  return new;
end;
$$;
create trigger inherit_review_inbox after insert or update on madzone.city_admins
for each row execute function madzone.inherit_review_inbox();
create trigger inherit_review_inbox after insert or update on madzone.platform_admins
for each row execute function madzone.inherit_review_inbox();

create function madzone.visible_player_notices()
returns table (id uuid, sent_at timestamptz, notice jsonb)
language sql stable set search_path = '' as $$
  select n.id, n.sent_at, jsonb_build_object(
    -- Keep the original draft ID for old clients. New clients use receiptId
    -- to read or dismiss exactly the revision they saw.
    'id', case when n.review_event in ('submitted','resubmitted') then n.draft_id else n.id end,
    'receiptId', n.id, 'title', n.title, 'body', n.body, 'scope', n.scope,
    'sentAt', n.sent_at, 'read', r.read_at is not null,
    'path', case when n.review_event in ('submitted','resubmitted')
        then '/operations/admin?section=game_review&city=' || n.city_slug || '&item=' || n.draft_id
      when n.review_event in ('changes_requested','rejected') then '/operations/builder/' || n.draft_id
      else madzone.notice_path(n) end)
      || case when n.review_event is not null then jsonb_build_object('event', n.review_event) else '{}'::jsonb end
  from madzone.notice_receipts r join madzone.command_notices n on n.id = r.notice_id
  where r.player_id = (select auth.uid()) and r.dismissed_at is null and n.sent_at is not null
    and (n.game_id is null or exists (select 1 from madzone.games g where g.id = n.game_id
      and g.published and g.moderated_at is null))
    and case when n.scope = 'game_review' then
      exists (select 1 from madzone.review_notice_audience(n, r.player_id))
      and case when n.review_event in ('submitted','resubmitted') then
        (select madzone.is_platform_owner()) or madzone.is_city_game_reviewer(n.city_slug)
      else exists (select 1 from madzone.builder_city_access(n.city_slug) a where not a.requires_mfa) end
    when n.scope in ('platform','city') then
      coalesce((select p.editorial from madzone.notice_preferences p where p.player_id = r.player_id), true)
    else exists (select 1 from madzone.game_starters s where s.game_id = n.game_id and s.player_id = r.player_id
      and not exists (select 1 from madzone.game_disqualifications d where d.game_id = s.game_id and d.team_id = s.team_id))
    end;
$$;

create or replace function public.player_notice_feed() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform madzone.require_player_profile();
  return (select coalesce(jsonb_agg(notice order by sent_at desc, id), '[]'::jsonb)
    from (select * from madzone.visible_player_notices() order by sent_at desc, id limit 100) recent);
end;
$$;

create or replace function public.mark_player_notice_read(notice uuid) returns void
language sql security definer set search_path = '' as $$
  update madzone.notice_receipts r set read_at = statement_timestamp()
  where r.player_id = (select auth.uid()) and r.read_at is null and r.notice_id in (
    select v.id from madzone.visible_player_notices() v
    where v.id = $1 or v.notice->>'id' = $1::text);
$$;

revoke all on function madzone.visible_player_notices(),
  madzone.track_notice_telegram_consent(), madzone.inherit_review_inbox(), madzone.notify_game_review(),
  madzone.record_review_notice(madzone.game_drafts,text,boolean),
  madzone.review_notice_audience(madzone.command_notices,uuid) from public, anon, authenticated;

create or replace function madzone.notice_job_allowed(job madzone.notice_delivery_jobs, target madzone.command_notices) returns boolean
language sql stable set search_path = '' as $$
  select target.sent_at is not null and job.expires_at > statement_timestamp()
    and (target.game_id is null or exists (select 1 from madzone.games g where g.id = target.game_id and g.published and g.moderated_at is null))
    and case when target.scope = 'game_review' then
      exists (select 1 from madzone.review_notice_audience(target, job.player_id))
      and (target.review_event <> 'changes_requested' or exists (select 1 from madzone.game_drafts d
        where d.id = target.draft_id and d.review_state = 'changes_requested' and d.version = target.review_version))
    else exists (select 1 from madzone.command_notice_audience(target, job.player_id)) end
    and case when job.channel = 'telegram' then
      exists (select 1 from madzone.telegram_connections c where c.player_id = job.player_id and c.chat_id::text = job.address and c.reachable)
      and case when target.scope in ('platform','city','game_review') then
        exists (select 1 from madzone.notice_preferences p where p.player_id = job.player_id and p.telegram
          and (case when target.scope = 'game_review' then p.telegram_changed_at else p.changed_at end) <= target.sent_at)
      else exists (select 1 from madzone.game_telegram_preferences p
        where p.game_id = target.game_id and p.player_id = job.player_id and p.enabled and p.updated_at <= target.sent_at) end
    else exists (select 1 from madzone.game_push_devices d where d.id = job.device_id and d.player_id = job.player_id and d.endpoint = job.address)
      and case when target.scope in ('platform','city','game_review') then
        exists (select 1 from madzone.notice_push_preferences p where p.device_id = job.device_id
          and p.player_id = job.player_id and p.enabled_at <= target.sent_at)
      else exists (select 1 from madzone.game_push_preferences p
        where p.device_id = job.device_id and p.player_id = job.player_id and p.game_id = target.game_id and p.enabled_at <= target.sent_at) end
    end;
$$;

create or replace function public.claim_command_notice_jobs(p_channel text, p_size integer default 12) returns jsonb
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
    'title', case when n.scope in ('platform','city','game_review') then n.title else 'Сообщение Командования' end,
    'body', case when n.scope in ('platform','city') then n.body
      when n.review_event in ('submitted','resubmitted') then 'Войди с двухфакторной защитой и открой уведомления MADZONE.'
      when n.review_event in ('changes_requested','rejected') then 'Комментарий к игре ждёт тебя в уведомлениях MADZONE.'
      when n.review_event = 'approved' then 'Открой уведомления MADZONE, чтобы перейти к игре.'
      else 'Открой игру, чтобы прочитать сообщение.' end,
    'path', case when n.scope in ('game_roster','game_active','game_finished','game_review') then '/account/notifications'
      else madzone.notice_path(n) end,
    'chat', case when j.channel = 'telegram' then j.address end,
    'subscription', case when j.channel = 'push' and d.endpoint = j.address then
      jsonb_build_object('endpoint', d.endpoint, 'keys', jsonb_build_object('p256dh', d.p256dh, 'auth', d.auth_secret)) end
  )), '[]'::jsonb) into result from claimed j join madzone.command_notices n on n.id = j.notice_id
  left join madzone.game_push_devices d on d.id = j.device_id;
  return result;
end;
$$;

-- The campaign history and its counts only include administrator broadcasts.
create or replace function public.command_notice_workspace() returns jsonb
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
      select * from madzone.command_notices n where n.sent_at is not null and n.scope <> 'game_review'
      and (owner or madzone.is_city_game_reviewer(n.city_slug))
      order by n.sent_at desc limit 30
    ) n left join madzone.cities c on c.slug = n.city_slug left join madzone.games g on g.id = n.game_id));
end;
$$;
