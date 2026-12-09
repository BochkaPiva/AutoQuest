create or replace function madzone.game_builder_save(p_draft uuid, p_expected_version integer, p_payload jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  item madzone.game_drafts := madzone.lock_game_builder_draft(p_draft);
begin
  if item.game_id is not null then raise exception 'builder_locked'; end if;

  -- The browser can lose the response after the database commits. An identical
  -- retry from that version acknowledges the write without advancing it again.
  if item.payload = p_payload and p_expected_version in (item.version, item.version - 1) then
    return item.version;
  end if;
  if item.version is distinct from p_expected_version then raise exception 'builder_conflict'; end if;
  perform madzone.validate_game_builder_payload(p_payload);

  update madzone.game_drafts d
  set payload = p_payload, version = d.version + 1, updated_at = statement_timestamp()
  where d.id = item.id
  returning d.version into item.version;
  return item.version;
end;
$$;
