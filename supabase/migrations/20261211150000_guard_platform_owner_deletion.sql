create or replace function madzone.account_deletion_block(player uuid)
returns text language sql stable set search_path = '' as $$
  select case
    when exists (
      select 1 from madzone.platform_admins departing
      where departing.player_id = player
        and madzone.assignment_active(departing.expires_at)
        and not exists (
          select 1 from madzone.platform_admins successor
          where successor.player_id <> player
            and madzone.assignment_active(successor.expires_at)
            and madzone.verified_admin_factor(successor.player_id, successor.factor_id)
            -- Only a permanent administrator can appoint or revoke other platform administrators.
            and (departing.expires_at is not null or successor.expires_at is null)
        )
    ) then 'last_admin'
    when exists (
      select 1 from madzone.teams t join madzone.team_members m on m.team_id = t.id
      where t.captain_id = player and m.user_id <> player
    ) then 'captain'
    when exists (
      select 1 from madzone.game_starters s
      cross join lateral madzone.game_clock(s.game_id, statement_timestamp()) k
      where s.player_id = player and k.phase in ('active', 'paused')
    ) then 'game_active'
    when exists (
      select 1 from storage.objects o where o.owner_id = player::text
    ) then 'storage'
    else 'ready'
  end;
$$;
