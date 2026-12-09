create function public.command_catalog(section text, city text default null, search text default null,
  state text default null, kind text default null, since date default null, until_date date default null,
  page_offset integer default 0, page_size integer default 8, item text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  needle text := lower(ltrim(left(coalesce(btrim(search), ''), 120), '@'));
  result jsonb;
begin
  perform madzone.require_platform_owner(false);
  with catalog as (
    select p.id::text, p.home_city as city_slug, p.nickname as sort_name, null::timestamptz as sort_date,
      case when x.player_id is null then 'active' else 'restricted' end as status, null::text as category,
      concat_ws(' ', p.nickname, p.display_name) as searchable,
      jsonb_build_object('name', p.display_name, 'nickname', p.nickname, 'team', t.name, 'teamId', t.id, 'avatarVersion', s.avatar_version,
        'owner', exists(select 1 from madzone.platform_admins a where a.player_id = p.id),
        'restriction', x.reason) as info
    from public.profiles p left join madzone.team_members m on m.user_id = p.id
    left join madzone.teams t on t.id = m.team_id left join madzone.player_restrictions x on x.player_id = p.id
    left join madzone.player_card_settings s on s.player_id = p.id
    where section = 'players' and p.nickname is not null
    union all
    select q.id::text, q.city_slug, q.name, q.created_at, q.status, null, concat_ws(' ', q.name, p.nickname),
      jsonb_build_object('name', q.name, 'nickname', p.nickname, 'motto', q.motto, 'hasPicture', q.picture is not null,
        'teamId', q.team_id, 'reason', q.reason, 'reviewedAt', q.reviewed_at)
    from madzone.team_creation_requests q join public.profiles p on p.id = q.applicant_id where section = 'requests'
    union all
    select t.id::text, coalesce(t.city_slug, p.home_city), t.name, null, null, null, concat_ws(' ', t.name, p.nickname),
      jsonb_build_object('name', t.name, 'nickname', p.nickname, 'motto', t.motto, 'hasPicture', t.picture is not null,
        'members', (select count(*) from madzone.team_members m where m.team_id = t.id))
    from madzone.teams t left join public.profiles p on p.id = t.captain_id where section = 'teams'
    union all
    select coalesce(case when not g.published and d.review_state = 'pending' then d.id end, g.id)::text,
      g.city_slug, g.title, g.starts_at,
      case when g.moderated_at is not null then 'archived' when g.published then 'published'
        when d.review_state = 'pending' then 'pending' else 'hidden' end,
      case when g.ranked then 'ranked' else 'test' end, g.title,
      jsonb_build_object('name', g.title, 'nickname', p.nickname, 'startsAt', g.starts_at, 'gameId', g.id, 'draftId', d.id,
        'entries', (select count(*) from madzone.game_entries e where e.game_id = g.id))
    from madzone.games g left join madzone.game_drafts d on d.game_id = g.id
    left join public.profiles p on p.id = d.author_id
    where section = 'games'
    union all
    select d.id::text, d.city_slug, d.payload->>'title', null,
      case when d.moderated_at is not null then 'archived' when d.review_state = 'changes_requested' then 'changes_requested' else 'draft' end,
      case when d.payload->>'ranked' = 'true' then 'ranked' else 'test' end, d.payload->>'title',
      jsonb_build_object('name', coalesce(nullif(d.payload->>'title', ''), 'Без названия'), 'nickname', p.nickname,
        'draftId', d.id, 'entries', 0)
    from madzone.game_drafts d left join public.profiles p on p.id = d.author_id
    where section = 'games' and d.game_id is null
    union all
    select d.id::text, d.city_slug, d.payload->>'title', d.updated_at, d.review_state, null,
      concat_ws(' ', d.payload->>'title', p.nickname),
      jsonb_build_object('name', d.payload->>'title', 'nickname', p.nickname, 'reviewVersion', d.version,
        'startsAt', d.payload->>'startsAt', 'reason', d.review_note, 'gameId', d.game_id)
    from madzone.game_drafts d join public.profiles p on p.id = d.author_id
    where section = 'game_review' and d.review_state in ('pending','changes_requested','approved') and d.moderated_at is null
    union all
    select l.request_id::text, coalesce(d.city_slug, g.city_slug, q.city_slug, p.home_city), l.subject, l.created_at,
      l.action, case when l.action like 'game_%' or l.action like 'archive_%' then 'game'
        when l.action in ('restrict_player','restore_player') then 'access' else 'crew' end,
      concat_ws(' ', l.subject, a.nickname, l.action, l.reason, case l.action
        when 'restrict_player' then 'Доступ ограничен' when 'restore_player' then 'Доступ восстановлен'
        when 'game_approved' then 'Игра опубликована' when 'game_changes_requested' then 'Маршрут возвращён'
        when 'approved' then 'Заявка экипажа одобрена' when 'rejected' then 'Заявка экипажа отклонена' end),
      jsonb_build_object('name', l.subject, 'nickname', a.nickname, 'reason', l.reason)
    from madzone.platform_moderation_log l left join public.profiles a on a.id = l.actor_id
    left join public.profiles p on p.id = l.subject_id left join madzone.game_drafts d on d.id = l.subject_id
    left join madzone.games g on g.id = l.subject_id left join madzone.team_creation_requests q on q.id = l.subject_id
    where section = 'history'
    union all
    select 'city-' || l.id, l.city_slug, coalesce(p.nickname, g.title, c.name), l.created_at, l.action, 'access',
      concat_ws(' ', p.nickname, a.nickname, g.title, c.name, l.action),
      jsonb_build_object('name', coalesce(p.nickname, g.title, c.name), 'nickname', a.nickname, 'gameId', g.id)
    from madzone.admin_role_log l join madzone.cities c on c.slug = l.city_slug
    left join public.profiles a on a.id = l.actor_id left join public.profiles p on p.id = l.player_id
    left join madzone.games g on g.id = l.game_id where section = 'history'
    union all
    select 'request-' || q.id, q.city_slug, q.name, q.created_at, 'team_submitted', 'crew',
      concat_ws(' ', p.nickname, q.name, 'заявка экипажа подана'),
      jsonb_build_object('name', q.name, 'nickname', p.nickname)
    from madzone.team_creation_requests q join public.profiles p on p.id = q.applicant_id where section = 'history'
  ), filtered as (
    select catalog.*, c.name as city_name, c.time_zone from catalog left join madzone.cities c on c.slug = catalog.city_slug
    where (city is null or catalog.city_slug = city)
      and (item is null or catalog.id = item)
      and (needle = '' or position(needle in lower(catalog.searchable)) > 0)
      and (kind is null or category = kind)
      and (since is null or (sort_date at time zone 'Asia/Omsk')::date >= since)
      and (until_date is null or (sort_date at time zone 'Asia/Omsk')::date <= until_date)
  ), matching as (
    select * from filtered where state is null or (case when state = 'reviewed' then status <> 'pending' else status = state end)
  )
  select jsonb_build_object('total', (select count(*) from matching),
    'pending', (select count(*) from filtered where status = 'pending'),
    'reviewed', (select count(*) from filtered where status <> 'pending'),
    'rows', coalesce((select jsonb_agg(row) from (
      select info || jsonb_build_object('id', id, 'city', city_name, 'citySlug', city_slug, 'zone', time_zone,
        'status', status, 'kind', category, 'createdAt', sort_date) as row
      from matching order by case when section = 'games' then status = 'archived' end,
        sort_date desc nulls last, lower(sort_name), id
      limit greatest(1, least(page_size, 30)) offset greatest(0, least(page_offset, 100000))
    ) rows), '[]'::jsonb)) into result;
  return result;
end;
$$;

create function public.command_item(section text, item uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform madzone.require_platform_owner(false);
  if section = 'players' then
    return (select jsonb_build_object(
      'crewRole', case when t.captain_id = p.id then 'Капитан' when m.is_deputy then 'Заместитель' else 'Участник' end,
      'protectedPlayer', exists(select 1 from madzone.platform_admins a where a.player_id = p.id)
        or exists(select 1 from madzone.city_admins a where a.player_id = p.id)
        or exists(select 1 from madzone.game_operators o cross join lateral madzone.game_clock(o.game_id, statement_timestamp()) clock
          where o.user_id = p.id and clock.phase in ('active','paused')),
      'commands', coalesce((select jsonb_agg(c.name order by c.name) from madzone.city_admins a join madzone.cities c on c.slug = a.city_slug where a.player_id = p.id),'[]'::jsonb),
      'authors', coalesce((select jsonb_agg(jsonb_build_object('name', c.name, 'remaining', a.remaining_games) order by c.name)
        from madzone.game_author_cities a join madzone.cities c on c.slug = a.city_slug where a.player_id = p.id),'[]'::jsonb),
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
      where l.subject_id = item and l.action in ('game_approved','game_changes_requested')),'[]'::jsonb));
  end if;
  return null;
end;
$$;

create function public.command_launches(city text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform madzone.require_platform_owner(false);
  return coalesce((select jsonb_agg(to_jsonb(row) order by row."startsAt") from (
    select g.id, g.title as name, c.name as city, c.time_zone as zone, g.starts_at as "startsAt",
      (select p.nickname from madzone.game_operators o join public.profiles p on p.id = o.user_id
        where o.game_id = g.id order by p.nickname limit 1) as nickname
    from madzone.games g join madzone.cities c on c.slug = g.city_slug
    where g.published and g.starts_at >= statement_timestamp() and (city is null or g.city_slug = city)
    order by g.starts_at, g.id limit 3
  ) row),'[]'::jsonb);
end;
$$;

revoke all on function public.command_catalog(text,text,text,text,text,date,date,integer,integer,text),
  public.command_item(text,uuid), public.command_launches(text) from public, anon, authenticated;
grant execute on function public.command_catalog(text,text,text,text,text,date,date,integer,integer,text),
  public.command_item(text,uuid), public.command_launches(text) to authenticated;

create function public.command_city_summary(city text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform madzone.require_platform_owner(false);
  return jsonb_build_object('commander', (select jsonb_build_object('id', p.id, 'name', p.display_name,
    'nickname', p.nickname, 'date', a.granted_at) from madzone.city_admins a join public.profiles p on p.id = a.player_id where a.city_slug = city),
    'authors', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname, 'remaining', a.remaining_games) order by p.nickname)
      from madzone.game_author_cities a join public.profiles p on p.id = a.player_id where a.city_slug = city),'[]'::jsonb),
    'zone', (select c.time_zone from madzone.cities c where c.slug = city));
end;
$$;
revoke all on function public.command_city_summary(text) from public, anon, authenticated;
grant execute on function public.command_city_summary(text) to authenticated;
