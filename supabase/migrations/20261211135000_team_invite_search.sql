create function madzone.team_invite_candidates(needle text)
returns table (nickname text, pending boolean)
language plpgsql stable security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  crew uuid;
  term text := lower(btrim(needle));
begin
  perform madzone.require_player_profile();
  select t.id into crew
  from madzone.team_members m
  join madzone.teams t on t.id = m.team_id
  where m.user_id = actor and (t.captain_id = actor or m.is_deputy);
  if crew is null then raise insufficient_privilege using message = 'not_captain'; end if;
  if term is null or term !~ '^[a-z0-9_]{2,24}$' then return; end if;

  return query
  select p.nickname, exists (
    select 1 from madzone.team_invites i where i.team_id = crew and i.invitee_id = p.id and i.status = 'pending'
  )
  from public.profiles p
  where p.id <> actor and p.home_city is not null and p.nickname ~ '^[a-z0-9_]{3,24}$'
    and position(term in p.nickname) > 0
    and not exists (select 1 from madzone.team_members m where m.user_id = p.id)
    and not exists (select 1 from madzone.player_restrictions r where r.player_id = p.id)
  order by
    case when p.nickname = term then 0 when starts_with(p.nickname, term) then 1 else 2 end,
    position(term in p.nickname), char_length(p.nickname), p.nickname
  limit 8;
end;
$$;

create function public.team_invite_candidates(needle text)
returns table (nickname text, pending boolean)
language sql stable set search_path = ''
as $$ select * from madzone.team_invite_candidates(needle); $$;

revoke all on function madzone.team_invite_candidates(text), public.team_invite_candidates(text)
  from public, anon, authenticated;
grant execute on function madzone.team_invite_candidates(text), public.team_invite_candidates(text) to authenticated;
