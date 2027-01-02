-- Preserve the original cohort even if a player changes their handle or leaves.
create table madzone.founding_players (
  seat smallint primary key check (seat between 1 and 10),
  player_id uuid unique references public.profiles(id) on delete set null
);
alter table madzone.founding_players enable row level security;
revoke all on madzone.founding_players from public, anon, authenticated;

create function madzone.join_old_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select from madzone.founding_players where seat = 10 or player_id = new.id)
    then return new; end if;
  -- Serialize the last few simultaneous signups and recheck after waiting.
  lock table madzone.founding_players in share row exclusive mode;
  insert into madzone.founding_players(seat, player_id)
    select coalesce(max(seat),0)+1, new.id from madzone.founding_players
    having coalesce(max(seat),0) < 10
    on conflict do nothing;
  return new;
end;
$$;
revoke all on function madzone.join_old_guard() from public, anon, authenticated;

create trigger join_old_guard after insert or update of nickname, home_city on public.profiles
  for each row when (new.nickname is not null and new.home_city is not null)
  execute function madzone.join_old_guard();

insert into madzone.founding_players(seat,player_id)
  select row_number() over (order by u.created_at, p.id), p.id
  from public.profiles p join auth.users u on u.id=p.id
  where p.nickname is not null and p.home_city is not null
  order by u.created_at, p.id limit 10;

-- Art permissions, never a source of authority for administrative operations.
create function madzone.profile_extras(p_player uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'oldGuard', exists(select from madzone.founding_players where player_id=p_player)::int,
    'adminThemes', exists(
      select from madzone.platform_admins a where a.player_id=p_player
        and madzone.assignment_active(a.expires_at) and madzone.verified_admin_factor(a.player_id,a.factor_id)
      union all
      select from madzone.city_admins a where a.player_id=p_player
        and madzone.assignment_active(a.expires_at) and madzone.verified_admin_factor(a.player_id,a.factor_id)
    )::int
  );
$$;
revoke all on function madzone.profile_extras(uuid) from public, anon, authenticated;

create or replace function madzone.visible_look(p_look madzone.player_looks, p_stats jsonb) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'accent', case
      when p_look.accent = 'pearl' and (p_stats->>'cleanFinishes')::int >= 1 then 'pearl'
      when p_look.accent in ('ice','iris','rose','amber') and (p_stats->>'finishes')::int >= 1 then p_look.accent
      else 'lime' end,
    'backdrop', case
      when p_look.backdrop = 'radio' and (p_stats->>'riddles')::int >= 1 then 'radio'
      when p_look.backdrop = 'track' and (p_stats->>'codes')::int >= 1 then 'track'
      when p_look.backdrop in ('city','aurora','pulse','orbit') then p_look.backdrop
      when p_look.backdrop in ('radar','prism') and extras->>'adminThemes' = '1' then p_look.backdrop
      else 'plain' end,
    'pins', array(select id from unnest(p_look.pins) with ordinality pin(id, pos)
      where madzone.allowed_profile_medal(id, p_stats)
         or (id='old-guard' and extras->>'oldGuard'='1')
      order by pos)
  ) from (select madzone.profile_extras(p_look.player_id) as extras) permission;
$$;

create or replace function madzone.styled_player_card(p_handle text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  card jsonb;
  look madzone.player_looks;
  stats jsonb;
begin
  perform madzone.require_player_profile();
  card := madzone.player_card(p_handle);
  if card is null then return null; end if;
  if (card->>'own')::boolean and jsonb_typeof(card->'progression') = 'object' then
    card := jsonb_set(card,'{progression}',(card->'progression') || madzone.profile_extras(auth.uid()));
  end if;
  -- Keep the same ordered set of games as the existing visibility rules.
  if jsonb_array_length(card->'history') > 0 then
    card := jsonb_set(card,'{history}',(
      select jsonb_agg(case when g.cover_path is null then item
        else item || jsonb_build_object('coverPath',g.cover_path) end order by position)
      from jsonb_array_elements(card->'history') with ordinality h(item,position)
      left join madzone.games g on g.id=(item->>'id')::uuid and g.published and g.moderated_at is null
    ));
  end if;
  select l.* into look from madzone.player_looks l join public.profiles p on p.id = l.player_id
    where p.nickname = (card->>'nickname');
  if not found then return card; end if;
  if look.player_id = auth.uid() then
    stats := card->'progression';
    card := card || jsonb_build_object('lookRevision', look.revision);
  else
    select (to_jsonb(p) - 'xp') || madzone.player_medal_progress(look.player_id)
      into stats from madzone.player_lifetime_progress(look.player_id) p;
  end if;
  return card || jsonb_build_object('look', madzone.visible_look(look, stats));
end;
$$;
