alter table madzone.admin_role_log
  add column reason text check (char_length(reason) between 3 and 300 and reason !~ '[[:cntrl:]]'),
  add column request_id uuid unique;

create function public.revoke_city_commander(city text, commander uuid, assigned_at timestamptz, reason text, request_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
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
    where a.player_id = actor and a.factor_id = factor for key share) then return 'forbidden'; end if;
  if exists (select 1 from madzone.admin_role_log l where l.request_id = $5 and l.action = 'revoke_admin'
    and l.city_slug = $1 and l.actor_id = actor and l.player_id = commander and l.reason = note) then return 'ok'; end if;
  delete from madzone.city_admins a where a.city_slug = $1 and a.player_id = commander and a.granted_at = assigned_at;
  if not found then return 'assignment_changed'; end if;
  insert into madzone.admin_role_log (city_slug, actor_id, player_id, action, reason, request_id)
    values ($1, actor, commander, 'revoke_admin', note, $5);
  return 'ok';
end;
$$;

-- Keep the existing RPC for other city actions. Revocation now requires a specific assignment and a reason.
alter function madzone.change_city_access(text,text,text,uuid,uuid) rename to change_city_access_original;
revoke all on function madzone.change_city_access_original(text,text,text,uuid,uuid) from public, anon, authenticated;
create function madzone.change_city_access(p_action text, p_city text, p_nickname text, p_game uuid, p_invite uuid)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if p_action = 'revoke_admin' then return 'confirmation_required'; end if;
  return madzone.change_city_access_original(p_action, p_city, p_nickname, p_game, p_invite);
end;
$$;

alter table madzone.platform_moderation_log add column context jsonb;

create function madzone.record_platform_audit_context() returns trigger
language plpgsql set search_path = '' as $$
declare
  city text;
  version integer;
begin
  if new.action in ('game_submitted','game_approved','game_changes_requested','archive_draft') then
    select d.city_slug, d.version - case when new.action = 'game_changes_requested' then 1 else 0 end
      into city, version from madzone.game_drafts d where d.id = new.subject_id;
  elsif new.action = 'archive_game' then
    select g.city_slug into city from madzone.games g where g.id = new.subject_id;
  elsif new.action in ('approved','rejected') then
    select q.city_slug into city from madzone.team_creation_requests q where q.id = new.subject_id;
  elsif new.action in ('restrict_player','restore_player') then
    select p.home_city into city from public.profiles p where p.id = new.subject_id;
  end if;
  new.context := jsonb_build_object('city', city, 'version', version,
    'actor', (select p.nickname from public.profiles p where p.id = new.actor_id));
  return new;
end;
$$;
create trigger record_platform_audit_context before insert on madzone.platform_moderation_log
for each row execute function madzone.record_platform_audit_context();

create or replace function madzone.submit_game_review(p_draft uuid, p_version integer) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  item madzone.game_drafts := madzone.lock_game_builder_draft(p_draft);
  game uuid;
begin
  if item.game_id is not null then return item.game_id; end if;
  game := madzone.compile_game_builder(p_draft, p_version);
  update madzone.games set published = false where id = game;
  delete from madzone.game_operators where game_id = game;
  update madzone.game_drafts set review_state = 'pending', review_note = null where id = p_draft;
  insert into madzone.platform_moderation_log (request_id, actor_id, subject_id, subject, action)
    values (gen_random_uuid(), item.author_id, item.id, coalesce(item.payload->>'title', ''), 'game_submitted');
  return game;
end;
$$;

create function madzone.command_event_title(action text) returns text
language sql immutable set search_path = '' as $$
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
    when 'game_changes_requested' then 'Маршрут возвращён автору' else 'Административное действие' end;
$$;

create function public.command_journal(city text default null, search text default null, kind text default null,
  since date default null, until_date date default null, page_offset integer default 0, page_size integer default 8, item text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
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
        when l.action in ('restrict_player','restore_player') then 'access' else 'crew' end as category
    from madzone.platform_moderation_log l left join public.profiles a on a.id = l.actor_id
    left join public.profiles p on p.id = l.subject_id left join madzone.game_drafts d on d.id = l.subject_id
    left join madzone.games g on g.id = l.subject_id left join madzone.team_creation_requests q on q.id = l.subject_id
    where l.action <> 'grant_one_game'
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
$$;

revoke all on function public.revoke_city_commander(text,uuid,timestamptz,text,uuid),
  madzone.change_city_access(text,text,text,uuid,uuid), madzone.record_platform_audit_context(), madzone.command_event_title(text),
  public.command_journal(text,text,text,date,date,integer,integer,text) from public, anon, authenticated;
grant execute on function public.revoke_city_commander(text,uuid,timestamptz,text,uuid), madzone.change_city_access(text,text,text,uuid,uuid),
  public.command_journal(text,text,text,date,date,integer,integer,text) to authenticated;
