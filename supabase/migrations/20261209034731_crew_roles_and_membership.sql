create table madzone.team_join_requests (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references madzone.teams(id) on delete cascade,
  applicant_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','declined')),
  created_at timestamptz not null default statement_timestamp()
);
create unique index team_join_pending_pair on madzone.team_join_requests(team_id,applicant_id) where status = 'pending';
create index team_join_applicant_idx on madzone.team_join_requests(applicant_id,created_at desc);
create index team_join_review_idx on madzone.team_join_requests(team_id,created_at) where status = 'pending';
alter table madzone.team_join_requests enable row level security;
revoke all on madzone.team_join_requests from public, anon, authenticated;

create function madzone.team_join_workspace(p_search text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  search text := lower(left(btrim(coalesce(p_search,'')),40));
begin
  perform madzone.require_player_profile();
  return jsonb_build_object(
    'eligible', not exists (select 1 from madzone.team_members where user_id = actor),
    'teams', coalesce((select jsonb_agg(to_jsonb(row)) from (
      select t.id,t.name,c.name as city,t.motto,t.picture is not null as "hasPicture",
        exists(select 1 from madzone.team_join_requests q where q.team_id = t.id and q.applicant_id = actor and q.status = 'pending') as pending
      from madzone.teams t left join madzone.cities c on c.slug = t.city_slug
      where char_length(search) >= 2 and position(search in lower(t.name)) > 0 and t.captain_id is not null
      order by lower(t.name),t.id limit 20
    ) row), '[]'::jsonb),
    'outgoing', coalesce((select jsonb_agg(to_jsonb(row)) from (
      select q.id,t.name,q.status from madzone.team_join_requests q join madzone.teams t on t.id = q.team_id
      where q.applicant_id = actor order by q.created_at desc,q.id limit 10
    ) row), '[]'::jsonb),
    'incoming', coalesce((select jsonb_agg(to_jsonb(row)) from (
      select q.id,p.nickname from madzone.team_members m join madzone.teams t on t.id = m.team_id
      join madzone.team_join_requests q on q.team_id = t.id join public.profiles p on p.id = q.applicant_id
      where m.user_id = actor and (t.captain_id = actor or m.is_deputy) and q.status = 'pending'
      order by q.created_at,q.id limit 50
    ) row), '[]'::jsonb)
  );
end;
$$;

create function madzone.apply_to_team(p_team uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare actor uuid := (select auth.uid());
begin
  perform madzone.require_player_profile();
  if not madzone.telegram_allowed_for(actor) then raise exception 'telegram_required'; end if;
  perform 1 from madzone.teams where id = p_team and captain_id is not null for key share;
  if not found then raise exception 'item_not_found'; end if;
  perform 1 from public.profiles where id = actor for update;
  if exists (select 1 from madzone.team_members where user_id = actor) then raise exception 'already_in_team'; end if;
  if exists (select 1 from madzone.team_join_requests where applicant_id = actor and team_id = p_team and status = 'pending')
    then return 'ok'; end if;
  if (select count(*) from madzone.team_join_requests where applicant_id = actor
    and (status = 'pending' or created_at > statement_timestamp() - interval '24 hours')) >= 8 then
    raise exception 'creation_limit';
  end if;
  insert into madzone.team_join_requests(team_id,applicant_id) values(p_team,actor);
  return 'ok';
end;
$$;

create function madzone.answer_team_join(p_request uuid, p_accept boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  target madzone.team_join_requests;
  decision text := case when p_accept then 'accepted' else 'declined' end;
begin
  perform madzone.require_player_profile();
  if p_accept is null then raise exception 'invalid_invite'; end if;
  perform 1 from madzone.teams t where t.id = (select team_id from madzone.team_join_requests where id = p_request)
    for update;
  select * into target from madzone.team_join_requests where id = p_request for update;
  if not found then raise exception 'item_not_found'; end if;
  if not exists (select 1 from madzone.team_members m join madzone.teams t on t.id = m.team_id
    where t.id = target.team_id and m.user_id = actor and (t.captain_id = actor or m.is_deputy))
    then raise exception 'not_captain'; end if;
  if target.status = decision then return 'ok'; end if;
  if target.status <> 'pending' then raise exception 'invalid_invite'; end if;
  if p_accept then
    if not madzone.telegram_allowed_for(target.applicant_id) then raise exception 'telegram_required'; end if;
    if exists (select 1 from madzone.player_restrictions where player_id = target.applicant_id) then raise exception 'player_restricted'; end if;
    insert into madzone.team_members(user_id,team_id) values (target.applicant_id,target.team_id) on conflict (user_id) do nothing;
    if not found then raise exception 'player_in_team'; end if;
  end if;
  update madzone.team_join_requests set status = decision where id = p_request;
  return 'ok';
end;
$$;

create or replace function madzone.captain_game_team() returns uuid
language plpgsql set search_path = '' as $$
declare crew uuid;
begin
  select t.id into crew from madzone.team_members m join madzone.teams t on t.id = m.team_id
  where m.user_id = (select auth.uid()) for update of t;
  if crew is null or not exists (
    select 1 from madzone.team_members m join madzone.teams t on t.id = m.team_id
    where t.id = crew and m.user_id = (select auth.uid()) and (t.captain_id = m.user_id or m.is_deputy)
  ) then raise exception 'not_captain'; end if;
  return crew;
end;
$$;

create function public.team_join_workspace(search text default null)
returns jsonb language sql stable set search_path = '' as $$ select madzone.team_join_workspace(search); $$;
create function public.apply_to_team(team uuid)
returns text language sql set search_path = '' as $$ select madzone.apply_to_team(team); $$;
create function public.answer_team_join(request uuid, accept boolean)
returns text language sql set search_path = '' as $$ select madzone.answer_team_join(request,accept); $$;

revoke all on function madzone.team_join_workspace(text), madzone.apply_to_team(uuid), madzone.answer_team_join(uuid,boolean),
  public.team_join_workspace(text), public.apply_to_team(uuid), public.answer_team_join(uuid,boolean)
  from public, anon, authenticated;
grant execute on function madzone.team_join_workspace(text), madzone.apply_to_team(uuid), madzone.answer_team_join(uuid,boolean),
  public.team_join_workspace(text), public.apply_to_team(uuid), public.answer_team_join(uuid,boolean)
  to authenticated;

create or replace function madzone.game_roster_workspace(game uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  with viewer as (select auth.uid() as id),
  captain as (
    select t.id, t.name, t.captain_id from viewer join madzone.team_members m on m.user_id = viewer.id join madzone.teams t on t.id = m.team_id where t.captain_id = viewer.id or m.is_deputy
  )
  select jsonb_build_object(
    'registrationOpen', g.registration_closes_at > now(),
    'captainRoster', (
      select jsonb_build_object(
        'teamName', t.name, 'hasDraft', e.game_id is not null, 'lockedAt', e.locked_at,
        'members', coalesce((
          select jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname,
            'selected', r.player_id is not null, 'isCaptain', p.id = t.captain_id)
            order by (p.id = t.captain_id) desc, lower(p.nickname))
          from madzone.team_members m
          join public.profiles p on p.id = m.user_id
          left join madzone.game_roster r on r.game_id = game and r.team_id = t.id and r.player_id = p.id
          where m.team_id = t.id
        ), '[]'::jsonb),
        'guests', coalesce((
          select jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname, 'status', r.guest_status) order by lower(p.nickname))
          from madzone.game_roster r join public.profiles p on p.id = r.player_id
          where r.game_id = game and r.team_id = t.id and r.guest_status is not null
        ), '[]'::jsonb),
        'lineup', coalesce((
          select jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname, 'isGuest', s.is_guest)
            order by s.is_guest, lower(p.nickname))
          from madzone.game_starters s join public.profiles p on p.id = s.player_id
          where s.game_id = game and s.team_id = t.id
        ), '[]'::jsonb)
      )
      from captain t left join madzone.game_entries e on e.game_id = game and e.team_id = t.id
    ),
    'guestInvites', coalesce((
      select jsonb_agg(jsonb_build_object('teamId', t.id, 'teamName', t.name, 'status', r.guest_status,
        'lockedAt', e.locked_at) order by t.name)
      from madzone.game_roster r
      join madzone.teams t on t.id = r.team_id
      join madzone.game_entries e on e.game_id = r.game_id and e.team_id = r.team_id
      where r.game_id = game and r.player_id = viewer.id and r.guest_status is not null
    ), '[]'::jsonb),
    'assignment', (
      select jsonb_build_object('teamName', t.name, 'isGuest', s.is_guest)
      from madzone.game_starters s join madzone.teams t on t.id = s.team_id
      where s.game_id = game and s.player_id = viewer.id
    )
  )
  from viewer, madzone.games g where viewer.id is not null and g.id = game and g.published;
$$;
