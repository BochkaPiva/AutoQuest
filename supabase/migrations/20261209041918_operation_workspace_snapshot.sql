create or replace function public.game_operation_workspace(game uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform madzone.require_player_profile();
  return madzone.game_operation_workspace(game)
    || jsonb_build_object('snapshotAt', floor(extract(epoch from statement_timestamp()) * 1000));
end;
$$;
