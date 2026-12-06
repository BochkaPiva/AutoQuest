create table madzone.player_card_settings (
  player_id uuid primary key references auth.users(id) on delete cascade,
  show_name boolean not null default false,
  avatar_version uuid,
  avatar_webp bytea,
  check ((avatar_version is null) = (avatar_webp is null)),
  check (avatar_webp is null or octet_length(avatar_webp) between 32 and 98304)
);

alter table madzone.player_card_settings enable row level security;
revoke all on madzone.player_card_settings from public, anon, authenticated;

create function madzone.edit_player_card(p_handle text, p_city text, p_name text, p_show_name boolean,
  p_avatar_mode text, p_avatar text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  player uuid := (select auth.uid());
  photo bytea;
  photo_version uuid;
begin
  perform madzone.require_player_profile();
  if p_avatar_mode is null or p_avatar_mode not in ('keep', 'replace', 'remove') then
    raise exception 'invalid_avatar';
  end if;
  if p_avatar_mode = 'replace' then
    if p_avatar is null or length(p_avatar) > 131072 then raise exception 'invalid_avatar'; end if;
    photo := decode(p_avatar, 'base64');
    if octet_length(photo) < 32 or substring(photo from 1 for 4) <> '\x52494646'::bytea
      or substring(photo from 9 for 4) <> '\x57454250'::bytea then raise exception 'invalid_avatar'; end if;
    photo_version := gen_random_uuid();
  end if;
  perform public.save_player_profile(p_handle, p_city, p_name, true);
  insert into madzone.player_card_settings as previous (player_id, show_name, avatar_version, avatar_webp)
    values (player, coalesce(p_show_name, false) and p_name is not null, photo_version, photo)
  on conflict (player_id) do update set show_name = excluded.show_name,
    avatar_version = case when p_avatar_mode = 'keep' then previous.avatar_version else excluded.avatar_version end,
    avatar_webp = case when p_avatar_mode = 'keep' then previous.avatar_webp else excluded.avatar_webp end;
end;
$$;

create function public.edit_player_card(p_handle text, p_city text, p_name text, p_show_name boolean,
  p_avatar_mode text, p_avatar text) returns void
language sql set search_path = ''
as $$ select madzone.edit_player_card(p_handle, p_city, p_name, p_show_name, p_avatar_mode, p_avatar); $$;

create function madzone.player_card(p_handle text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform madzone.require_player_profile();
  return (
    with viewer as (select auth.uid() as id),
    subject as (
      select p.id, p.nickname, p.display_name, c.name as city, s.avatar_version, s.show_name, m.team_id, p.id = v.id as own
      from viewer v join public.profiles p on (p_handle is null and p.id = v.id) or p.nickname = lower(p_handle)
      join madzone.cities c on c.slug = p.home_city
      left join madzone.player_card_settings s on s.player_id = p.id
      left join madzone.team_members m on m.user_id = p.id
      where p.nickname is not null
    ), runs as (
      select g.id, g.title, g.starts_at, c.time_zone,
        case when progress.finished_at is not null then 'finished' when clock.phase = 'stopped' then 'closed' else 'expired' end as outcome
      from subject p join madzone.game_starters s on s.player_id = p.id
      join madzone.games g on g.id = s.game_id and g.published
      join madzone.cities c on c.slug = g.city_slug
      join lateral madzone.game_clock(g.id, statement_timestamp()) clock on true
      left join madzone.room_progress progress on progress.game_id = s.game_id and progress.team_id = s.team_id
      where clock.phase in ('stopped', 'expired') or progress.finished_at is not null
    ), summary as (
      select (select count(*) from runs) as games,
        (select count(*) from subject p join madzone.room_finds f on f.player_id = p.id) as finds
    )
    select jsonb_build_object(
      'nickname', p.nickname, 'name', case when p.own or p.show_name then p.display_name end,
      'showName', case when p.own then coalesce(p.show_name, false) end,
      'city', p.city, 'avatarVersion', p.avatar_version, 'own', p.own,
      'games', summary.games, 'wins', case when summary.games = 0 then 0 end, 'codes', summary.finds,
      'team', (
        select jsonb_build_object('name', t.name, 'members', coalesce((
          select jsonb_agg(to_jsonb(recent)) from (
            select member.nickname, ms.avatar_version as "avatarVersion"
            from madzone.team_members tm join public.profiles member on member.id = tm.user_id
            left join madzone.player_card_settings ms on ms.player_id = member.id
            where tm.team_id = t.id and member.nickname is not null
            order by tm.user_id = t.captain_id desc, member.nickname limit 3
          ) recent
        ), '[]'::jsonb))
        from madzone.teams t where t.id = p.team_id
      ),
      'canInvite', not p.own and p.team_id is null and exists (
        select 1 from madzone.teams t where t.captain_id = (select id from viewer)
      ),
      'history', coalesce((select jsonb_agg(to_jsonb(recent) order by recent."startsAt" desc) from (
        select id, title, starts_at as "startsAt", time_zone as "timeZone", outcome
        from runs order by starts_at desc, id limit 10
      ) recent), '[]'::jsonb)
    )
    from subject p cross join summary
  );
end;
$$;

create function public.player_card(p_handle text default null) returns jsonb
language sql stable set search_path = ''
as $$ select madzone.player_card(p_handle); $$;

create function madzone.player_avatar(p_handle text, p_version uuid) returns text
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform madzone.require_player_profile();
  return (
    select encode(s.avatar_webp, 'base64')
    from madzone.player_card_settings s join public.profiles p on p.id = s.player_id
    where p.nickname = lower(p_handle) and p.home_city is not null and s.avatar_version = p_version
  );
end;
$$;

create function public.player_avatar(p_handle text, p_version uuid) returns text
language sql stable set search_path = ''
as $$ select madzone.player_avatar(p_handle, p_version); $$;

revoke execute on function madzone.edit_player_card(text, text, text, boolean, text, text),
  public.edit_player_card(text, text, text, boolean, text, text), madzone.player_card(text), public.player_card(text),
  madzone.player_avatar(text, uuid), public.player_avatar(text, uuid) from public, anon, authenticated;
grant execute on function madzone.edit_player_card(text, text, text, boolean, text, text),
  public.edit_player_card(text, text, text, boolean, text, text), madzone.player_card(text), public.player_card(text),
  madzone.player_avatar(text, uuid), public.player_avatar(text, uuid) to authenticated;

create or replace function madzone.team_workspace() returns jsonb
language sql stable security definer set search_path = ''
as $$
  with viewer as (select auth.uid() as id),
  membership as (
    select team.id, team.name, team.captain_id
    from viewer
    join madzone.team_members member on member.user_id = viewer.id
    join madzone.teams team on team.id = member.team_id
  )
  select jsonb_build_object(
    'hasProfile', exists (select 1 from public.profiles profile where profile.id = viewer.id and profile.nickname is not null),
    'canCreate', not exists (select 1 from membership)
      and exists (select 1 from madzone.team_creators creator where creator.user_id = viewer.id),
    'team', (
      select jsonb_build_object(
        'name', membership.name,
        'isCaptain', coalesce(membership.captain_id = viewer.id, false),
        'members', (
          select jsonb_agg(
            jsonb_build_object('id', member.user_id, 'nickname', profile.nickname, 'displayName', profile.display_name, 'avatarVersion', look.avatar_version, 'isCaptain', member.user_id = membership.captain_id)
            order by (member.user_id = membership.captain_id) desc, lower(profile.nickname)
          )
          from madzone.team_members member
          join public.profiles profile on profile.id = member.user_id
            left join madzone.player_card_settings look on look.player_id = member.user_id
          where member.team_id = membership.id
        )
      )
      from membership
    ),
    'invites', coalesce((
      select jsonb_agg(
        jsonb_build_object('id', invite.id, 'teamName', team.name) order by invite.created_at desc
      )
      from madzone.team_invites invite
      join madzone.teams team on team.id = invite.team_id
      where invite.invitee_id = viewer.id and invite.status = 'pending'
    ), '[]'::jsonb)
  )
  from viewer
  where viewer.id is not null;
$$;
