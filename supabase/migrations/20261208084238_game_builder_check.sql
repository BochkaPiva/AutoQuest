create function public.game_builder_check(draft uuid, expected_version integer, payload jsonb)
returns boolean language plpgsql security invoker set search_path = ''
as $$
declare
  checked_version integer := expected_version;
begin
  -- Run the same authorization, validation and constraints as publication.
  -- Both RPCs perform only database writes inside this rolled-back block.
  if payload is not null then
    checked_version := public.game_builder_save(draft, expected_version, payload);
  end if;
  perform public.game_builder_publish(draft, checked_version);
  raise sqlstate 'MZ001' using message = 'builder_check_complete';
exception when sqlstate 'MZ001' then
  return true;
end;
$$;

revoke all on function public.game_builder_check(uuid, integer, jsonb) from public, anon;
grant execute on function public.game_builder_check(uuid, integer, jsonb) to authenticated;
