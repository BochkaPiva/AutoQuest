alter table madzone.platform_admins add column expires_at timestamptz;
alter table madzone.city_admins add column expires_at timestamptz;
alter table madzone.city_admin_invites add column assignment_expires_at timestamptz;
alter table madzone.game_author_cities add column expires_at timestamptz;
alter table madzone.game_drafts add column quota_state text
  check (quota_state in ('reserved', 'charged', 'legacy'));

-- Existing finite allowances were already decremented when these drafts were created.
update madzone.game_drafts d set quota_state = 'legacy'
from madzone.game_author_cities a
where a.city_slug = d.city_slug and a.player_id = d.author_id and a.remaining_games is not null;

drop trigger consume_game_allowance on madzone.game_drafts;
drop function madzone.consume_game_allowance();
create index game_drafts_reserved_by_author on madzone.game_drafts(author_id, city_slug)
where quota_state = 'reserved';

create function madzone.assignment_active(until_at timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select until_at is null or until_at > statement_timestamp();
$$;

create function madzone.builder_city_access(p_city text)
returns table (remaining integer, reserved integer, requires_mfa boolean, expires_at timestamptz)
language sql stable set search_path = '' as $$
  with viewer as (
    select auth.uid() as id, madzone.admin_mfa_factor(false) as factor
  ), privileged as (
    select o.factor_id, o.expires_at from madzone.platform_admins o cross join viewer v
    where o.player_id = v.id and madzone.assignment_active(o.expires_at) and madzone.verified_admin_factor(v.id, o.factor_id)
    union all
    select c.factor_id, c.expires_at from madzone.city_admins c cross join viewer v
    where c.city_slug = p_city and c.player_id = v.id and madzone.assignment_active(c.expires_at)
      and madzone.verified_admin_factor(v.id, c.factor_id)
  ), scope as (
    select null::integer as remaining, r.factor_id is distinct from v.factor as requires_mfa, r.expires_at, 0 as priority
    from privileged r cross join viewer v
    union all
    select a.remaining_games, false, a.expires_at, 1
    from madzone.game_author_cities a cross join viewer v
    where a.city_slug = p_city and a.player_id = v.id and madzone.assignment_active(a.expires_at)
  )
  select scope.remaining, (select count(*)::integer from madzone.game_drafts d cross join viewer v
      where d.author_id = v.id and d.city_slug = p_city and d.quota_state = 'reserved'),
    scope.requires_mfa, scope.expires_at
  from scope order by requires_mfa, priority, expires_at desc nulls first limit 1;
$$;

create function madzone.require_builder_city(p_city text, p_new_draft boolean) returns void
language plpgsql set search_path = '' as $$
declare access record;
begin
  perform madzone.require_player_profile();
  if p_new_draft then
    perform 1 from madzone.game_author_cities a
    where a.city_slug = p_city and a.player_id = (select auth.uid()) for share;
  end if;
  select * into access from madzone.builder_city_access(p_city);
  if not found or access.requires_mfa then raise exception 'builder_forbidden' using errcode = '42501'; end if;
  if p_new_draft and access.remaining is not null and access.remaining <= access.reserved then
    raise exception 'builder_allowance_used';
  end if;
end;
$$;

create function madzone.apply_game_review_quota() returns trigger
language plpgsql set search_path = '' as $$
declare
  access record;
  allowance integer;
begin
  if new.moderated_at is not null or new.review_state = 'rejected' then
    if old.quota_state = 'reserved' then
      perform 1 from madzone.game_author_cities a where a.city_slug = new.city_slug and a.player_id = new.author_id for update;
      new.quota_state := null;
    end if;
  elsif new.review_state = 'pending' and old.review_state is distinct from 'pending' and old.quota_state is null then
    -- This runs in the submit transaction, with the author as the current actor.
    select * into access from madzone.builder_city_access(new.city_slug);
    if not found or access.requires_mfa or new.author_id is distinct from (select auth.uid()) then
      raise exception 'builder_forbidden' using errcode = '42501';
    end if;
    if access.remaining is not null then
      select a.remaining_games into allowance from madzone.game_author_cities a
      where a.city_slug = new.city_slug and a.player_id = new.author_id and madzone.assignment_active(a.expires_at) for update;
      if not found or allowance is not null and allowance <= (select count(*) from madzone.game_drafts d
        where d.author_id = new.author_id and d.city_slug = new.city_slug and d.quota_state = 'reserved') then
        raise exception 'builder_allowance_used';
      end if;
      if allowance is not null then new.quota_state := 'reserved'; end if;
    end if;
  elsif new.review_state = 'approved' and old.review_state is distinct from 'approved' and old.quota_state = 'reserved' then
    update madzone.game_author_cities a set remaining_games = a.remaining_games - 1
      where a.city_slug = new.city_slug and a.player_id = new.author_id and a.remaining_games > 0;
    if not found then raise exception 'builder_allowance_missing'; end if;
    new.quota_state := 'charged';
  end if;
  return new;
end;
$$;
create trigger apply_game_review_quota before update of review_state, moderated_at on madzone.game_drafts
for each row execute function madzone.apply_game_review_quota();

create function public.command_change_role(
  role_name text, nickname text, request_id uuid, city text default null,
  term_until timestamptz default null, games integer default null
) returns text language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  actor_factor uuid := madzone.admin_mfa_factor(true);
  player uuid;
  player_factor uuid;
  scope_until timestamptz;
  owner boolean;
  action text;
  receipt madzone.platform_moderation_log;
begin
  perform madzone.require_player_profile();
  if actor_factor is null then return 'mfa'; end if;
  if $3 is null or $1 is null or $1 not in ('organizer','commander','owner','owner_revoke')
    or not madzone.assignment_active($5) or ($5 is not null and not isfinite($5))
    or ($1 = 'organizer' and ($6 is null or $6 < 0 or $6 > 10000)) then return 'invalid'; end if;
  select p.id into player from public.profiles p where p.nickname = lower(btrim($2)) and p.home_city is not null;
  if player is null then return 'invalid_player'; end if;

  select a.expires_at into scope_until from madzone.platform_admins a
    where a.player_id = actor and a.factor_id = actor_factor and madzone.assignment_active(a.expires_at) for share;
  owner := found;
  if not owner then
    if $1 <> 'organizer' then return 'forbidden'; end if;
    select a.expires_at into scope_until from madzone.city_admins a
      where a.city_slug = $4 and a.player_id = actor and a.factor_id = actor_factor
        and madzone.assignment_active(a.expires_at) for share;
    if not found then return 'forbidden'; end if;
  end if;
  if scope_until is not null and ($5 is null or $5 > scope_until or $1 like 'owner%') then return 'term_exceeds_access'; end if;
  if $1 like 'owner%' and (player = actor or $4 is not null) then return 'invalid_player'; end if;
  action := case $1 when 'organizer' then 'set_author_role' when 'commander' then 'set_commander_term'
    when 'owner' then 'set_platform_admin' else 'revoke_platform_admin' end;

  perform pg_advisory_xact_lock(hashtextextended($3::text, 0));
  select * into receipt from madzone.platform_moderation_log l where l.request_id = $3;
  if found then
    return case when receipt.actor_id = actor and receipt.subject_id = player and receipt.action = action then 'ok' else 'invalid' end;
  end if;

  if $1 in ('organizer','commander') then
    perform 1 from madzone.cities c where c.slug = $4 for update;
    if not found then return 'forbidden'; end if;
    if $1 = 'organizer' then
      perform 1 from madzone.game_author_cities a where a.city_slug = $4 and a.player_id = player
        and (scope_until is null or a.expires_at <= scope_until) for update;
      if not found and exists (select 1 from madzone.game_author_cities a where a.city_slug = $4 and a.player_id = player)
        then return 'term_exceeds_access'; end if;
      if $6 < (select count(*) from madzone.game_drafts d where d.city_slug = $4 and d.author_id = player
        and d.quota_state = 'reserved') then return 'quota_reserved'; end if;
      insert into madzone.game_author_cities (city_slug, player_id, remaining_games, expires_at) values ($4, player, $6, $5)
        on conflict (city_slug, player_id) do update set remaining_games = excluded.remaining_games, expires_at = excluded.expires_at;
    else
      if exists (select 1 from madzone.city_admins a where a.city_slug = $4 and madzone.assignment_active(a.expires_at) and a.player_id <> player)
        then return 'city_occupied'; end if;
      update madzone.city_admins a set expires_at = $5
        where a.city_slug = $4 and a.player_id = player and madzone.assignment_active(a.expires_at)
          and (scope_until is null or a.expires_at <= scope_until);
      if not found then
        if exists (select 1 from madzone.city_admins a where a.city_slug = $4 and madzone.assignment_active(a.expires_at))
          then return 'term_exceeds_access'; end if;
        if player = actor then return 'invalid_player'; end if;
        update madzone.city_admin_invites i set state = 'revoked' where i.city_slug = $4 and i.state = 'pending';
        insert into madzone.city_admin_invites (city_slug, player_id, issued_by, assignment_expires_at)
          values ($4, player, actor, $5);
      end if;
    end if;
    insert into madzone.admin_role_log(city_slug, actor_id, player_id, action) values ($4, actor, player, action);
  elsif $1 = 'owner' then
    select f.id into player_factor from auth.mfa_factors f
      where f.user_id = player and f.factor_type = 'totp' and f.status = 'verified' order by f.updated_at desc, f.id limit 1;
    if player_factor is null then return 'player_mfa_required'; end if;
    insert into madzone.platform_admins (player_id, factor_id, expires_at) values (player, player_factor, $5)
      on conflict (player_id) do update set factor_id = excluded.factor_id, expires_at = excluded.expires_at;
  else
    update madzone.platform_admins a set expires_at = statement_timestamp() where a.player_id = player;
    if not found then return 'unchanged'; end if;
  end if;
  insert into madzone.platform_moderation_log (request_id, actor_id, subject_id, subject, action, reason)
    values ($3, actor, player, $2, action, coalesce($4, ''));
  return 'ok';
end;
$$;
revoke all on function public.command_change_role(text,text,uuid,text,timestamptz,integer) from public, anon, authenticated;
grant execute on function public.command_change_role(text,text,uuid,text,timestamptz,integer) to authenticated;

revoke all on function madzone.assignment_active(timestamptz), madzone.builder_city_access(text),
  madzone.require_builder_city(text,boolean), madzone.apply_game_review_quota() from public, anon, authenticated;

-- Existing authorization entry points enforce the same assignment end time.
CREATE OR REPLACE FUNCTION madzone.require_platform_owner(p_fresh boolean)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := (select auth.uid());
  enrolled uuid;
begin
  select factor_id into enrolled from madzone.platform_admins where player_id = actor and madzone.assignment_active(expires_at);
  if enrolled is null or not madzone.verified_admin_factor(actor, enrolled) then
    raise exception 'platform_forbidden' using errcode = '42501';
  end if;
  if madzone.admin_mfa_factor(p_fresh) is distinct from enrolled then
    raise exception 'fresh_mfa_required' using errcode = '42501';
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION madzone.command_event_title(action text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case action
    when 'invite' then 'Приглашён комендант' when 'appoint_self' then 'Комендант назначен'
    when 'accept' then 'Комендант назначен' when 'decline' then 'Приглашение отклонено'
    when 'cancel_invite' then 'Приглашение отозвано' when 'revoke_admin' then 'Права коменданта отозваны'
    when 'create_city' then 'Город добавлен' when 'grant_author' then 'Выдан допуск организатора'
    when 'revoke_author' then 'Допуск организатора отозван' when 'grant_operator' then 'Назначен диспетчер'
    when 'revoke_operator' then 'Допуск диспетчера отозван' when 'grant_captain' then 'Выдан допуск капитана'
    when 'revoke_captain' then 'Допуск капитана отозван' when 'restrict_player' then 'Доступ ограничен'
    when 'restore_player' then 'Доступ восстановлен' when 'archive_game' then 'Игра в архиве'
    when 'archive_draft' then 'Черновик в архиве' when 'team_submitted' then 'Заявка экипажа подана'
    when 'approved' then 'Заявка экипажа одобрена' when 'rejected' then 'Заявка экипажа отклонена'
    when 'game_submitted' then 'Маршрут отправлен на проверку' when 'game_approved' then 'Игра опубликована'
    when 'game_rejected' then 'Маршрут отклонён'
    when 'game_changes_requested' then 'Маршрут возвращён автору' when 'set_author_role' then 'Изменены срок и лимит организатора'
    when 'set_commander_term' then 'Назначение коменданта обновлено'
    when 'set_platform_admin' then 'Назначен главный администратор'
    when 'revoke_platform_admin' then 'Отозваны права главного администратора' else 'Административное действие' end;
$function$;

CREATE OR REPLACE FUNCTION public.command_journal(city text DEFAULT NULL::text, search text DEFAULT NULL::text, kind text DEFAULT NULL::text, since date DEFAULT NULL::date, until_date date DEFAULT NULL::date, page_offset integer DEFAULT 0, page_size integer DEFAULT 8, item text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  needle text := lower(ltrim(left(coalesce(btrim(search), ''), 120), '@'));
  result jsonb;
begin
  perform madzone.require_platform_owner(false);
  with events as (
    select l.request_id::text as id, l.subject as name,
      case when l.context is not null then l.context->>'city' else coalesce(d.city_slug, g.city_slug, q.city_slug, p.home_city) end as city_slug,
      case when l.context is not null then l.context->>'actor' else a.nickname end as nickname,
      l.created_at, l.action as status, l.reason, (l.context->>'version')::integer as version, null::text as game_name,
      case when l.action like 'game_%' or l.action like 'archive_%' then 'game'
        when l.action in ('restrict_player','restore_player','set_platform_admin','revoke_platform_admin') then 'access' else 'crew' end as category
    from madzone.platform_moderation_log l left join public.profiles a on a.id = l.actor_id
    left join public.profiles p on p.id = l.subject_id left join madzone.game_drafts d on d.id = l.subject_id
    left join madzone.games g on g.id = l.subject_id left join madzone.team_creation_requests q on q.id = l.subject_id
    where l.action not in ('grant_one_game','set_author_role','set_commander_term')
    union all
    select 'city-' || l.id, coalesce(p.nickname, g.title, c.name), l.city_slug, a.nickname, l.created_at, l.action, l.reason, null, g.title, 'access'
    from madzone.admin_role_log l join madzone.cities c on c.slug = l.city_slug
    left join public.profiles a on a.id = l.actor_id left join public.profiles p on p.id = l.player_id
    left join madzone.games g on g.id = l.game_id
    union all
    select 'request-' || q.id, q.name, q.city_slug, p.nickname, q.created_at, 'team_submitted', null, null, null, 'crew'
    from madzone.team_creation_requests q join public.profiles p on p.id = q.applicant_id
  ), matching as (
    select e.*, c.name as city_name, madzone.command_event_title(e.status) as action_title
    from events e left join madzone.cities c on c.slug = e.city_slug
    where (city is null or e.city_slug = city) and (item is null or e.id = item) and (kind is null or e.category = kind)
      and (since is null or e.created_at >= since::timestamp at time zone 'Asia/Omsk')
      and (until_date is null or e.created_at < (until_date + 1)::timestamp at time zone 'Asia/Omsk')
      and (needle = '' or position(needle in lower(concat_ws(' ', e.name, e.nickname, c.name, e.game_name,
        e.status, madzone.command_event_title(e.status), e.reason))) > 0)
  )
  select jsonb_build_object('total', (select count(*) from matching), 'rows', coalesce((select jsonb_agg(row) from (
    select jsonb_build_object('id', id, 'name', name, 'city', city_name, 'nickname', nickname, 'createdAt', created_at,
      'status', status, 'actionTitle', action_title, 'reason', reason, 'reviewVersion', version, 'gameName', game_name) as row
    from matching order by created_at desc, id
    limit greatest(1, least(page_size, 30)) offset greatest(0, least(page_offset, 100000))
  ) rows), '[]'::jsonb)) into result;
  return result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.command_item(section text, item uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform madzone.require_platform_owner(false);
  if section = 'players' then
    return (select jsonb_build_object(
      'crewRole', case when t.captain_id = p.id then 'Капитан' when m.is_deputy then 'Заместитель' else 'Участник' end,
      'owner', exists(select 1 from madzone.platform_admins a where a.player_id = p.id and madzone.assignment_active(a.expires_at)),
      'ownerExpiresAt', (select a.expires_at from madzone.platform_admins a where a.player_id = p.id and madzone.assignment_active(a.expires_at)),
      'protectedPlayer', exists(select 1 from madzone.platform_admins a where a.player_id = p.id)
        or exists(select 1 from madzone.city_admins a where a.player_id = p.id)
        or exists(select 1 from madzone.game_operators o cross join lateral madzone.game_clock(o.game_id, statement_timestamp()) clock
          where o.user_id = p.id and clock.phase in ('active','paused')),
      'commands', coalesce((select jsonb_agg(c.name order by c.name) from madzone.city_admins a join madzone.cities c on c.slug = a.city_slug where a.player_id = p.id and madzone.assignment_active(a.expires_at)),'[]'::jsonb),
      'authors', coalesce((select jsonb_agg(jsonb_build_object('name', c.name, 'remaining', a.remaining_games) order by c.name)
        from madzone.game_author_cities a join madzone.cities c on c.slug = a.city_slug where a.player_id = p.id and madzone.assignment_active(a.expires_at)),'[]'::jsonb),
      'operators', coalesce((select jsonb_agg(jsonb_build_object('name', g.title, 'date', g.starts_at, 'zone', c.time_zone) order by g.starts_at desc)
        from madzone.game_operators o join madzone.games g on g.id = o.game_id join madzone.cities c on c.slug = g.city_slug where o.user_id = p.id and g.moderated_at is null),'[]'::jsonb),
      'decision', (select jsonb_build_object('date', l.created_at, 'actor', a.nickname, 'reason', l.reason)
        from madzone.platform_moderation_log l left join public.profiles a on a.id = l.actor_id
        where l.subject_id = p.id and l.action in ('restrict_player','restore_player') order by l.created_at desc limit 1))
      from public.profiles p left join madzone.team_members m on m.user_id = p.id left join madzone.teams t on t.id = m.team_id where p.id = item);
  elsif section = 'teams' then
    return (select jsonb_build_object('roster', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.display_name,
      'nickname', p.nickname, 'role', case when t.captain_id = p.id then 'Капитан' when m.is_deputy then 'Заместитель' else 'Участник' end)
      order by (t.captain_id = p.id) desc, m.is_deputy desc, p.nickname) from madzone.team_members m join public.profiles p on p.id = m.user_id where m.team_id = t.id),'[]'::jsonb),
      'waiting', (select count(*) from madzone.team_join_requests q where q.team_id = t.id and q.status = 'pending'),
      'captains', coalesce((select jsonb_agg(jsonb_build_object('nickname', p.nickname, 'date', l.created_at) order by l.created_at desc)
        from madzone.team_management_log l left join public.profiles p on p.id = l.target_id where l.team_id = t.id and l.action = 'transfer'),'[]'::jsonb)) from madzone.teams t where t.id = item);
  elsif section = 'requests' then
    return (select jsonb_build_object('decision', jsonb_build_object('date', q.reviewed_at, 'actor', p.nickname, 'reason', q.reason))
      from madzone.team_creation_requests q left join madzone.platform_moderation_log l on l.subject_id = q.id
        and l.action in ('approved','rejected')
      left join public.profiles p on p.id = l.actor_id where q.id = item);
  elsif section = 'games' then
    return (select jsonb_build_object('phase', clock.phase, 'operators', coalesce((select jsonb_agg(p.nickname order by p.nickname)
      from madzone.game_operators o join public.profiles p on p.id = o.user_id where o.game_id = g.id),'[]'::jsonb),
      'operator', madzone.is_game_operator(g.id),
      'runExists', exists(select 1 from madzone.game_run_control r where r.game_id = g.id)) from madzone.games g
      cross join lateral madzone.game_clock(g.id, statement_timestamp()) clock where g.id = item);
  elsif section = 'game_review' then
    return jsonb_build_object('history', coalesce((select jsonb_agg(jsonb_build_object('action', l.action, 'date', l.created_at,
      'actor', p.nickname, 'reason', l.reason) order by l.created_at desc)
      from madzone.platform_moderation_log l left join public.profiles p on p.id = l.actor_id
      where l.subject_id = item and l.action in ('game_approved','game_changes_requested','game_rejected')),'[]'::jsonb));
  end if;
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION madzone.is_platform_owner()
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select exists (select 1 from madzone.platform_admins where player_id = (select auth.uid()) and madzone.assignment_active(expires_at)
    and factor_id = madzone.admin_mfa_factor(false));
$function$;

CREATE OR REPLACE FUNCTION madzone.is_city_game_reviewer(p_city text)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from madzone.city_admins a
    where a.city_slug = p_city and a.player_id = (select auth.uid())
      and a.factor_id = madzone.admin_mfa_factor(false) and madzone.assignment_active(a.expires_at)
  );
$function$;

CREATE OR REPLACE FUNCTION madzone.add_managed_city(p_slug text, p_name text, p_time_zone text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := (select auth.uid());
  factor uuid := madzone.admin_mfa_factor(true);
begin
  perform madzone.require_player_profile();
  if factor is null then return 'mfa'; end if;
  if not exists (select 1 from madzone.platform_admins a
    where a.player_id = actor and a.factor_id = factor and madzone.assignment_active(a.expires_at) for share) then return 'forbidden'; end if;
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
$function$;

CREATE OR REPLACE FUNCTION madzone.city_role_history(p_city text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with authorized as (
    select madzone.admin_mfa_factor(false) as factor, (select auth.uid()) as viewer
  )
  select case when exists (
    select 1 from authorized a where a.factor is not null and (
      exists (select 1 from madzone.platform_admins owner where owner.player_id = a.viewer and owner.factor_id = a.factor and madzone.assignment_active(owner.expires_at))
      or exists (select 1 from madzone.city_admins admin where admin.city_slug = p_city
        and admin.player_id = a.viewer and admin.factor_id = a.factor and madzone.assignment_active(admin.expires_at)))
  ) then coalesce((
    select jsonb_agg(to_jsonb(event) order by event.id desc) from (
      select log.id::text, log.created_at as at, log.action, actor.nickname as actor, player.nickname as player
      from madzone.admin_role_log log
      left join public.profiles actor on actor.id = log.actor_id
      left join public.profiles player on player.id = log.player_id
      where log.city_slug = p_city order by log.id desc limit 50
    ) event
  ), '[]'::jsonb) end;
$function$;

CREATE OR REPLACE FUNCTION public.revoke_city_commander(city text, commander uuid, assigned_at timestamp with time zone, reason text, request_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := (select auth.uid());
  factor uuid := madzone.admin_mfa_factor(true);
  note text := btrim(regexp_replace($4, '[[:space:]]+', ' ', 'g'));
begin
  perform madzone.require_player_profile();
  if factor is null then return 'mfa'; end if;
  if note is null or char_length(note) not between 3 and 300 or note ~ '[[:cntrl:]]'
    or commander is null or assigned_at is null or $5 is null then return 'invalid'; end if;
  perform 1 from madzone.cities c where c.slug = $1 for update;
  if not found or not exists (select 1 from madzone.platform_admins a
    where a.player_id = actor and a.factor_id = factor and madzone.assignment_active(a.expires_at) for share) then return 'forbidden'; end if;
  if exists (select 1 from madzone.admin_role_log l where l.request_id = $5 and l.action = 'revoke_admin'
    and l.city_slug = $1 and l.actor_id = actor and l.player_id = commander and l.reason = note) then return 'ok'; end if;
  delete from madzone.city_admins a where a.city_slug = $1 and a.player_id = commander and a.granted_at = assigned_at;
  if not found then return 'assignment_changed'; end if;
  insert into madzone.admin_role_log (city_slug, actor_id, player_id, action, reason, request_id)
    values ($1, actor, commander, 'revoke_admin', note, $5);
  return 'ok';
end;
$function$;

CREATE OR REPLACE FUNCTION madzone.decide_game_draft(p_draft uuid, p_version integer, decision text, p_note text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := (select auth.uid());
  item madzone.game_drafts;
  factor uuid := madzone.admin_mfa_factor(false);
  note text := nullif(btrim(p_note),'');
begin
  perform madzone.require_player_profile();
  if (decision is null or decision not in ('approved','changes_requested','rejected')) or p_version is null then raise exception 'invalid_decision'; end if;
  select * into item from madzone.game_drafts where id = p_draft and moderated_at is null for update;
  if not found or item.author_id = actor then
    raise exception using errcode = '42501', message = 'city_review_forbidden';
  end if;
  perform 1 from madzone.city_admins a where a.city_slug = item.city_slug and a.player_id = actor
    and a.factor_id = factor and madzone.assignment_active(a.expires_at) for share;
  if not found then raise exception using errcode = '42501', message = 'city_review_forbidden'; end if;
  if factor is distinct from madzone.admin_mfa_factor(true) then
    raise exception using errcode = '42501', message = 'fresh_mfa_required';
  end if;
  if item.review_state = decision and item.version = p_version + (case when decision = 'approved' then 0 else 1 end) then return 'ok'; end if;
  if item.review_state is distinct from 'pending' then raise exception 'decision_already_made'; end if;
  if item.version <> p_version then raise exception 'builder_conflict'; end if;
  if decision = 'approved' then
    update madzone.games set published = true where id = item.game_id and city_slug = item.city_slug
      and registration_closes_at > clock_timestamp();
    if not found then raise exception 'builder_invalid_schedule'; end if;
    insert into madzone.game_operators(game_id,user_id) values (item.game_id,item.author_id) on conflict do nothing;
    update madzone.game_drafts set review_state = decision where id = p_draft;
  else
    if note is null or char_length(note) not between 3 and 300 then raise exception 'reason_required'; end if;
    update madzone.game_drafts set game_id = null, review_state = decision, review_note = note,
      version = version + 1, updated_at = statement_timestamp() where id = p_draft;
    delete from madzone.games where id = item.game_id;
  end if;
  insert into madzone.platform_moderation_log(request_id, actor_id, subject_id, subject, action, reason)
  values (gen_random_uuid(), actor, p_draft, coalesce(item.payload ->> 'title',''), 'game_' || decision, note);
  return 'ok';
end;
$function$;

CREATE OR REPLACE FUNCTION madzone.appoint_owner_to_city(p_city text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := (select auth.uid());
  factor uuid := madzone.admin_mfa_factor(true);
begin
  perform madzone.require_platform_owner(true);
  perform 1 from madzone.cities where slug = p_city for update;
  if not found then return 'forbidden'; end if;
  if exists (select 1 from madzone.city_admins where city_slug = p_city and player_id = actor and factor_id = factor and madzone.assignment_active(expires_at))
    then return 'ok'; end if;
  if exists (select 1 from madzone.city_admin_invites where city_slug = p_city and state = 'pending' and expires_at > now())
    then return 'city_occupied'; end if;
  insert into madzone.city_admins(city_slug, player_id, factor_id) values (p_city, actor, factor)
  on conflict (city_slug) do update set player_id = excluded.player_id, factor_id = excluded.factor_id,
    granted_at = now(), expires_at = null where not madzone.assignment_active(city_admins.expires_at);
  if not found then return 'city_occupied'; end if;
  insert into madzone.admin_role_log(city_slug, actor_id, player_id, action) values (p_city, actor, actor, 'appoint_self');
  return 'ok';
end;
$function$;

CREATE OR REPLACE FUNCTION madzone.change_city_access_original(p_action text, p_city text, p_nickname text, p_game uuid, p_invite uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  owner := exists (select 1 from madzone.platform_admins a where a.player_id = actor and a.factor_id = factor and madzone.assignment_active(a.expires_at) for share);
  if p_action in ('accept','decline') then
    select * into invite from madzone.city_admin_invites i where i.id = p_invite and i.player_id = actor and i.state = 'pending'
      and i.expires_at > statement_timestamp() and madzone.assignment_active(i.assignment_expires_at);
    if not found or not exists (select 1 from madzone.platform_admins a where a.player_id = invite.issued_by
      and madzone.assignment_active(a.expires_at) and madzone.verified_admin_factor(a.player_id, a.factor_id) for share) then return 'invitation_unavailable'; end if;
    if p_action = 'accept' then
      insert into madzone.city_admins (city_slug, player_id, factor_id, expires_at) values (city, actor, factor, invite.assignment_expires_at)
      on conflict (city_slug) do update set player_id = excluded.player_id, factor_id = excluded.factor_id, granted_at = now(), expires_at = excluded.expires_at;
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
      and a.factor_id = factor and madzone.assignment_active(a.expires_at) for share) then return 'forbidden'; end if;
    select id into player from public.profiles where nickname = lower(btrim(p_nickname));
    if player is null then return 'invalid_player'; end if;
    case p_action
      when 'grant_author' then
        insert into madzone.game_author_cities (city_slug, player_id) values (city, player) on conflict do nothing;
      when 'revoke_author' then
        update madzone.game_author_cities set expires_at = statement_timestamp()
          where city_slug = city and player_id = player and madzone.assignment_active(expires_at);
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
$function$;

CREATE OR REPLACE FUNCTION madzone.grant_one_game(p_city text, p_nickname text, p_request uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := (select auth.uid());
  factor uuid := madzone.admin_mfa_factor(true);
  author uuid;
begin
  if factor is null then return 'mfa'; end if;
  if p_request is null then return 'invalid'; end if;
  perform 1 from madzone.cities where slug = p_city for update;
  if not found then return 'forbidden'; end if;
  if not exists (select 1 from madzone.platform_admins where player_id = actor and factor_id = factor and madzone.assignment_active(expires_at) for share)
    and not exists (select 1 from madzone.city_admins where city_slug = p_city and player_id = actor and factor_id = factor and madzone.assignment_active(expires_at) for share)
    then return 'forbidden'; end if;
  select id into author from public.profiles where nickname = lower(btrim(p_nickname)) and home_city is not null;
  if author is null then return 'invalid_player'; end if;
  if exists (select 1 from madzone.platform_moderation_log where request_id = p_request and actor_id = actor
    and subject_id = author and action = 'grant_one_game') then return 'ok'; end if;
  insert into madzone.game_author_cities(city_slug, player_id, remaining_games) values (p_city, author, 1)
  on conflict (city_slug, player_id) do update set remaining_games = madzone.game_author_cities.remaining_games + 1
    where madzone.game_author_cities.remaining_games is not null and madzone.assignment_active(madzone.game_author_cities.expires_at);
  if not found then return 'unlimited_author'; end if;
  insert into madzone.platform_moderation_log(request_id, actor_id, subject_id, subject, action, reason)
    values (p_request, actor, author, p_nickname, 'grant_one_game', p_city);
  insert into madzone.admin_role_log(city_slug, actor_id, player_id, action) values (p_city, actor, author, 'grant_author');
  return 'ok';
end;
$function$;

CREATE OR REPLACE FUNCTION madzone.city_admin_workspace()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with viewer as (
    select auth.uid() as id, madzone.admin_mfa_factor(false) as factor, madzone.admin_mfa_factor(true) is not null as fresh
  ), access as (
    select v.*, exists (select 1 from madzone.platform_admins p where p.player_id = v.id
      and madzone.assignment_active(p.expires_at) and madzone.verified_admin_factor(v.id, p.factor_id)) as has_owner_role,
      exists (select 1 from madzone.platform_admins p where p.player_id = v.id and p.factor_id = v.factor and madzone.assignment_active(p.expires_at)) as owner,
      exists (select 1 from madzone.city_admins a where a.player_id = v.id
        and madzone.assignment_active(a.expires_at) and madzone.verified_admin_factor(v.id, a.factor_id)) as has_city_role
    from viewer v
  )
  select jsonb_build_object('owner', a.owner, 'fresh', a.fresh,
    'hasAdminRole', a.has_owner_role or a.has_city_role,
    'invites', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'city', c.name, 'expiresAt', i.expires_at) order by i.expires_at)
      from madzone.city_admin_invites i join madzone.cities c on c.slug = i.city_slug
      where i.player_id = a.id and i.state = 'pending' and i.expires_at > statement_timestamp() and madzone.assignment_active(i.assignment_expires_at)
    ), '[]'::jsonb),
    'cities', coalesce((
      select jsonb_agg(jsonb_build_object(
        'slug', c.slug, 'name', c.name, 'admin', admin.nickname, 'adminExpiresAt', holder.expires_at,
        'pending', case when a.owner then (
          select p.nickname from madzone.city_admin_invites i join public.profiles p on p.id = i.player_id
          where i.city_slug = c.slug and i.state = 'pending' and i.expires_at > statement_timestamp() and madzone.assignment_active(i.assignment_expires_at)
        ) end,
        'authorGrants', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname,
          'remaining', g.remaining_games, 'expiresAt', g.expires_at) order by p.nickname)
          from madzone.game_author_cities g join public.profiles p on p.id = g.player_id
          where g.city_slug = c.slug and madzone.assignment_active(g.expires_at)), '[]'::jsonb),
        'authors', coalesce((select jsonb_agg(p.nickname order by p.nickname) from madzone.game_author_cities grant_row
          join public.profiles p on p.id = grant_row.player_id where grant_row.city_slug = c.slug and madzone.assignment_active(grant_row.expires_at)), '[]'::jsonb),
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
      left join madzone.city_admins holder on holder.city_slug = c.slug and madzone.assignment_active(holder.expires_at)
      left join public.profiles admin on holder.player_id = admin.id
      where a.owner or (holder.player_id = a.id and holder.factor_id = a.factor)
    ), '[]'::jsonb))
  from access a where a.id is not null;
$function$;

CREATE OR REPLACE FUNCTION public.command_city_summary(city text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform madzone.require_platform_owner(false);
  return jsonb_build_object('commander', (select jsonb_build_object('id', p.id, 'name', p.display_name,
    'nickname', p.nickname, 'date', a.granted_at, 'expiresAt', a.expires_at) from madzone.city_admins a join public.profiles p on p.id = a.player_id where a.city_slug = city and madzone.assignment_active(a.expires_at)),
    'authors', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname, 'remaining', a.remaining_games, 'expiresAt', a.expires_at) order by p.nickname)
      from madzone.game_author_cities a join public.profiles p on p.id = a.player_id where a.city_slug = city and madzone.assignment_active(a.expires_at)),'[]'::jsonb),
    'zone', (select c.time_zone from madzone.cities c where c.slug = city));
end;
$function$;

CREATE OR REPLACE FUNCTION madzone.game_builder_create(p_city text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := (select auth.uid());
  new_draft uuid;
begin
  perform madzone.require_builder_city(p_city, true);

  insert into madzone.game_drafts (author_id, city_slug, payload)
  values (actor, p_city, jsonb_build_object(
    'title', '', 'summary', '', 'startsAt', '', 'registrationClosesAt', '', 'meetingPoint', '',
    'durationMinutes', 90, 'minPlayers', 2, 'maxPlayers', 6, 'ranked', false, 'stages', '[]'::jsonb
  ))
  returning id into new_draft;
  return new_draft;
end;
$function$;

CREATE OR REPLACE FUNCTION madzone.lock_game_builder_draft(p_draft uuid)
 RETURNS madzone.game_drafts
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare item madzone.game_drafts;
begin
  perform madzone.require_player_profile();
  select d.* into item
  from madzone.game_drafts d
  where d.id = p_draft and d.author_id = (select auth.uid()) and d.moderated_at is null
  for update of d;
  if not found then raise exception 'builder_forbidden' using errcode = '42501'; end if;
  perform madzone.require_builder_city(item.city_slug, false);
  if item.review_state = 'rejected' then raise exception 'builder_locked'; end if;
  return item;
end;
$function$;

CREATE OR REPLACE FUNCTION madzone.game_builder_workspace(p_draft uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid := (select auth.uid());
begin
  perform madzone.require_player_profile();
  return (
    with allowed as (
      select c.slug, c.name, c.time_zone, a.remaining as remaining_games, a.reserved, a.requires_mfa
      from madzone.cities c cross join lateral madzone.builder_city_access(c.slug) a
    ), review as (
      select d.* from madzone.game_drafts d where d.id = p_draft and d.review_state = 'pending'
        and d.moderated_at is null and d.author_id <> actor
        and (madzone.is_platform_owner() or madzone.is_city_game_reviewer(d.city_slug))
    ), own_items as (
      select d.*, false as reviewer from madzone.game_drafts d
        join allowed a on a.slug = d.city_slug where d.author_id = actor and d.moderated_at is null
      union all select review.*, true from review
    ), summaries as (
      select d.*, jsonb_build_object('id',d.id,'city',d.city_slug,'title',coalesce(d.payload ->> 'title',''),
        'version',d.version,'gameId',case when g.published and g.moderated_at is null then d.game_id end,
        'status',case when g.moderated_at is not null then 'archived' when d.review_state = 'pending' then 'pending'
          when d.review_state = 'changes_requested' then 'changes_requested'
          when d.review_state = 'rejected' then 'rejected' when d.game_id is not null then 'published' else 'draft' end,
        'reviewNote',d.review_note,'updatedAt',d.updated_at) as summary
      from own_items d left join madzone.games g on g.id = d.game_id
    ), city_list as (
      select slug,name,time_zone,remaining_games,reserved,requires_mfa,false as review_only from allowed
      union all
      select c.slug,c.name,c.time_zone,0,0,false,true from madzone.cities c join review r on r.city_slug = c.slug
        where not exists (select 1 from allowed a where a.slug = c.slug)
    )
    select jsonb_build_object(
      'cities', coalesce((select jsonb_agg(jsonb_build_object('slug',slug,'name',name,'timeZone',time_zone,
        'remaining',remaining_games,'reserved',reserved,'requiresMfa',requires_mfa,'reviewOnly',review_only) order by name) from city_list), '[]'::jsonb),
      'drafts', coalesce((select jsonb_agg(summary order by updated_at desc,id) from summaries where not reviewer), '[]'::jsonb),
      'draft', (select summary || jsonb_build_object('payload',payload,'reviewer',reviewer,
        'quotaReserved', quota_state in ('reserved','legacy'),
        'canDecide', reviewer and madzone.is_city_game_reviewer(city_slug)) from summaries where id = p_draft)
    )
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.game_media_author(draft uuid, medium uuid, writing boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('id',m.id,'mime',m.mime,'bytes',m.bytes,'ready',m.ready,
    'path',m.draft_id::text || '/' || m.id::text)
  from madzone.game_media m join madzone.game_drafts d on d.id = m.draft_id
  where d.id = draft and m.id = medium and d.moderated_at is null
    and ((d.author_id = (select auth.uid()) and exists (select 1 from madzone.builder_city_access(d.city_slug) a where not a.requires_mfa))
      or (not writing and d.review_state = 'pending' and d.author_id <> (select auth.uid())
        and (madzone.is_platform_owner() or madzone.is_city_game_reviewer(d.city_slug))))
    and (case when writing then d.game_id is null and d.review_state is distinct from 'rejected' else m.ready end);
$function$;

CREATE OR REPLACE FUNCTION madzone.platform_directory(p_section text, p_city text, p_search text, p_offset integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    left join madzone.city_admins a on a.city_slug = c.slug and madzone.assignment_active(a.expires_at)
    left join public.profiles p on p.id = a.player_id;
    return rows;
  end if;

  if p_section = 'players' then
    select jsonb_agg(to_jsonb(r)) into rows from (
      select p.id, p.nickname, p.display_name as name, c.name as city, t.name as team,
        x.reason as restriction, exists (select 1 from madzone.platform_admins a where a.player_id = p.id and madzone.assignment_active(a.expires_at)) as owner,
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
$function$;
