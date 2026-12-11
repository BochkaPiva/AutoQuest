create function madzone.account_deletion_block(player uuid)
returns text language sql stable set search_path = '' as $$
  select case
    when exists (
      select 1 from madzone.platform_admins a where a.player_id = player
    ) and not exists (
      select 1 from madzone.platform_admins a where a.player_id <> player
        and madzone.verified_admin_factor(a.player_id, a.factor_id)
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

create function public.player_account_deletion_status()
returns text language sql stable security definer set search_path = '' as $$
  select case when auth.uid() is null then 'forbidden' else madzone.account_deletion_block(auth.uid()) end;
$$;

create function madzone.guard_account_deletion()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  blocking_reason text;
begin
  if exists (select 1 from madzone.platform_admins where player_id = old.id) then
    lock table madzone.platform_admins in share row exclusive mode;
  end if;
  blocking_reason := madzone.account_deletion_block(old.id);
  if blocking_reason <> 'ready' then
    raise exception using message = 'account_deletion_' || blocking_reason;
  end if;
  return old;
end;
$$;

create trigger madzone_guard_account_deletion before delete on auth.users
for each row execute function madzone.guard_account_deletion();

revoke all on function madzone.account_deletion_block(uuid), madzone.guard_account_deletion(),
  public.player_account_deletion_status() from public, anon, authenticated;
grant execute on function public.player_account_deletion_status() to authenticated;
