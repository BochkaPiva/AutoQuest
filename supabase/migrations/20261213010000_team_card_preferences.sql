-- Permanent crew titles are based on confirmed finishes across both ranked and unranked games.
create function madzone.team_title_requirement(title_key text) returns integer
language sql immutable strict set search_path = '' as $$
  select case title_key when 'signal' then 1 when 'beam' then 5 when 'route' then 15
    when 'landmark' then 35 when 'legend' then 75 end;
$$;

alter table madzone.teams
  add column cover_key text not null default 'night' check (cover_key in ('night', 'factory', 'route', 'finale')),
  add column title_key text check (title_key is null or madzone.team_title_requirement(title_key) is not null);

-- One result per (game_id, team_id), removed while a protocol is under review.
create index if not exists game_result_teams_team_idx on madzone.game_result_teams(team_id, game_id);
create function madzone.team_official_finishes(p_team uuid) returns bigint
language sql stable strict set search_path = '' as $$
  select count(*) from madzone.game_result_teams r
  join madzone.games g on g.id = r.game_id and g.moderated_at is null
  where r.team_id = p_team and not exists (
    select 1 from madzone.game_disqualifications d where d.game_id = r.game_id and d.team_id = r.team_id
  );
$$;

revoke all on function madzone.team_official_finishes(uuid), madzone.team_title_requirement(text)
  from public, anon, authenticated;

create or replace function madzone.team_profile() returns jsonb
language sql stable security definer set search_path = '' as $$
  with crew as materialized (
    select t.id, t.motto, t.picture is not null as has_picture, t.cover_key, t.title_key,
      t.captain_id = m.user_id or m.is_deputy as can_manage, madzone.team_official_finishes(t.id) as finishes
    from madzone.teams t join madzone.team_members m on m.team_id = t.id
    where m.user_id = (select auth.uid())
  )
  select jsonb_build_object('id', c.id, 'motto', c.motto, 'hasPicture', c.has_picture,
    'cover', c.cover_key, 'finishes', c.finishes, 'canManage', c.can_manage,
    'title', case when madzone.team_title_requirement(c.title_key) <= c.finishes then c.title_key end,
    'deputies', coalesce((select jsonb_agg(d.user_id) from madzone.team_members d
      where d.team_id = c.id and d.is_deputy), '[]'::jsonb))
  from crew c;
$$;

create or replace function madzone.manage_team(p_request uuid, p_team uuid, p_action text, p_player uuid, p_motto text, p_picture text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  captain uuid;
  deputy boolean;
  note text;
  card jsonb;
  chosen_cover text;
  chosen_title text;
begin
  perform madzone.require_player_profile();
  if p_request is null then raise exception 'invalid_decision'; end if;
  select captain_id, cover_key, title_key into captain, chosen_cover, chosen_title
    from madzone.teams where id = p_team for update;
  if not found then raise exception 'item_not_found'; end if;
  -- Keep the public RPC signature and existing picture actions compatible with older clients.
  if p_action = 'edit_card' then
    card := p_motto::jsonb;
    p_action := case when p_picture is not null then 'replace_picture'
      when card->>'removePicture' = 'true' then 'remove_picture' else 'edit' end;
  end if;
  if exists (select 1 from madzone.team_management_log where request_id = p_request
    and actor_id = actor and team_id = p_team and action = p_action and target_id is not distinct from p_player) then return 'ok'; end if;
  select is_deputy into deputy from madzone.team_members where team_id = p_team and user_id = actor;
  if not found then raise exception 'not_captain'; end if;

  if p_action in ('edit', 'replace_picture', 'remove_picture') then
    if actor is distinct from captain and not deputy then raise exception 'not_captain'; end if;
    if card is not null then
      chosen_cover := card->>'cover';
      chosen_title := nullif(card->>'title', '');
      if chosen_cover is null or chosen_cover not in ('night', 'factory', 'route', 'finale')
        then raise exception 'invalid_cover'; end if;
      if chosen_title is not null and not coalesce(
        madzone.team_title_requirement(chosen_title) <= madzone.team_official_finishes(p_team), false
      ) then raise exception 'invalid_title'; end if;
      p_motto := card->>'motto';
    end if;
    note := nullif(btrim(normalize(p_motto)), '');
    if char_length(note) > 120 or note ~ '[[:cntrl:]]' then raise exception 'invalid_motto'; end if;
    update madzone.teams set motto = note, cover_key = chosen_cover, title_key = chosen_title,
      picture = case when p_action = 'replace_picture' then madzone.decode_team_picture(p_picture)
        when p_action = 'remove_picture' then null else picture end
      where id = p_team;
  elsif p_action in ('promote', 'demote', 'transfer') then
    if captain is distinct from actor then raise exception 'not_captain'; end if;
    if p_player = actor or not exists (select 1 from madzone.team_members where team_id = p_team and user_id = p_player)
      or exists (select 1 from madzone.player_restrictions where player_id = p_player) then raise exception 'invalid_player'; end if;
    update madzone.team_members set is_deputy = (p_action = 'promote')
      where user_id = p_player and (p_action = 'transfer' or is_deputy <> (p_action = 'promote'));
    if not found then return 'unchanged'; end if;
    if p_action = 'transfer' then
      update madzone.teams set captain_id = p_player where id = p_team;
      update madzone.team_members set is_deputy = false where user_id = actor;
    end if;
  else raise exception 'invalid_decision';
  end if;
  insert into madzone.team_management_log(request_id, team_id, actor_id, target_id, action)
    values (p_request, p_team, actor, p_player, p_action);
  return 'ok';
end;
$$;
