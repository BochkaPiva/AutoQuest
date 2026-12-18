-- Existing routes may already have printed labels or active crews. Newly
-- compiled routes use the new format, including hidden codes and clock gates.
alter table madzone.game_routes add column numeric_codes boolean not null default false;
alter table madzone.game_codes drop constraint game_codes_code_check,
  add constraint game_codes_code_check check (code collate "C" ~ '^([0-9]{3,7}|[A-Z0-9]{5})$');
alter table madzone.game_audit_events drop constraint game_audit_events_check,
  add constraint game_audit_events_check check (code is null or
    (kind in ('code_accepted','code_bonus') and code collate "C" ~ '^([0-9]{3,7}|[A-Z0-9]{5})$'));

-- Preserve locking, reviewer permissions, rate limits and the secret-item hooks.
do $$
declare
  body text;
  original text;
begin
  original := pg_get_functiondef('madzone.game_builder_publish_base(uuid,integer)'::regprocedure);
  body := replace(original, 'game_routes (game_id, duration_minutes, manual_start) values (game, duration::smallint, true)',
    'game_routes (game_id, duration_minutes, manual_start, numeric_codes) values (game, duration::smallint, true, true)');
  if body=original then raise exception 'missing route format hook'; end if;
  original := body;
  body := replace(body,$old$code_value is null or code_value collate "C" !~ '^[A-Z0-9]{5}$'$old$,
    $new$jsonb_typeof(code_item->'value') is distinct from 'string' or code_value collate "C" !~ '^[0-9]{3,7}$'$new$);
  if body=original then raise exception 'missing game code hook'; end if;
  original := body;
  body := replace(body,$old$or not madzone.has_riddle_answer_text(stage->'answers'->>0)$old$,
    $new$or (stage->'answers'->>0) collate "C" !~ '^[0-9]{3,7}$'$new$);
  if body=original then raise exception 'missing clock code hook'; end if;
  execute body;

  original := pg_get_functiondef('madzone.compile_story_items()'::regprocedure);
  body := replace(original,$old$code_value !~ '^[A-Z0-9]{5}$'$old$,
    $new$(case when new.review_state='pending' or exists (
      select 1 from madzone.game_routes r where r.game_id=new.game_id and r.numeric_codes
    ) then code_value collate "C" !~ '^[0-9]{3,7}$' else code_value collate "C" !~ '^[A-Z0-9]{5}$' end)$new$);
  if body=original then raise exception 'missing secret code hook'; end if;
  execute body;

  original := pg_get_functiondef('madzone.submit_game_room_code_before_incidents(uuid,integer,text)'::regprocedure);
  body := replace(original,$old$normalized !~ '^[A-Z0-9]{5}$'$old$,
    $new$(case when exists (select 1 from madzone.game_routes r where r.game_id=p_game and r.numeric_codes)
      then normalized collate "C" !~ '^[0-9]{3,7}$' else normalized collate "C" !~ '^[A-Z0-9]{5}$' end)$new$);
  if body=original then raise exception 'missing submit code hook'; end if;
  execute body;

  original := pg_get_functiondef('madzone.game_room(uuid)'::regprocedure);
  body := replace(original,'if items is null then return room; end if;',
    $new$if exists (select 1 from madzone.game_routes r where r.game_id=p_game and r.numeric_codes) then
    room := room || '{"numericCodes":true}'::jsonb;
  end if;
  if items is null then return room; end if;$new$);
  if body=original then raise exception 'missing room format hook'; end if;
  execute body;
end $$;
