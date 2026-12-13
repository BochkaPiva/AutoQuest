-- Validate the compiled route on submission and approval, never while saving
-- work in progress. Both game_builder_check and game_builder_publish pass here.
create function madzone.validate_game_reward_events() returns trigger
language plpgsql set search_path = '' as $$
declare
  marked record;
  has_signal boolean := false;
begin
  if new.payload ? 'gameFormat' and new.payload->'gameFormat' not in ('"classic"'::jsonb, '"sprint"'::jsonb) then
    raise exception 'builder_invalid_game_format';
  end if;
  if new.payload->>'gameFormat' = 'sprint' and not exists (
    select 1 from madzone.game_routes route where route.game_id = new.game_id
      and route.duration_minutes between 30 and 90
      and new.payload->'durationMinutes' = to_jsonb(route.duration_minutes)
  ) then raise exception 'builder_invalid_game_format'; end if;

  for marked in
    select stage.ordinality as position, stage.value->>'clockGate' as gate, code.value as item
    from jsonb_array_elements(new.payload->'stages') with ordinality stage
    cross join lateral jsonb_array_elements(nullif(stage.value->'codes', 'null')) code
    where code.value ? 'isShumSignal'
  loop
    if jsonb_typeof(marked.item->'isShumSignal') <> 'boolean' then
      raise exception 'builder_invalid_shum_signal' using detail = marked.position::text;
    end if;
    if marked.item->'isShumSignal' = 'true'::jsonb then
      if has_signal or marked.gate is not null or not exists (
        select 1 from madzone.game_codes c
        where c.game_id = new.game_id and c.stage_position = marked.position
          and c.code = upper(btrim(marked.item->>'value') collate "C")
      ) then raise exception 'builder_invalid_shum_signal' using detail = marked.position::text; end if;
      has_signal := true;
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function madzone.validate_game_reward_events() from public, anon, authenticated;
create trigger validate_game_reward_events before update of review_state on madzone.game_drafts
  for each row when (new.review_state in ('pending','approved'))
  execute function madzone.validate_game_reward_events();

-- Only approved, locked drafts supply reward metadata. Old games with no
-- explicit format retain their ordinary finish and do not imply a classic.
create or replace function madzone.player_medal_progress(p_player uuid) returns jsonb
language sql stable strict set search_path = '' as $$
  select jsonb_build_object(
    'participations', count(*) filter (where r.codes > 0 or r.riddles > 0 or exists (
      select 1 from madzone.game_stage_actions a
      where a.game_id = r.game_id and a.team_id = r.team_id and a.actor_id = p_player
        and a.kind in ('complete', 'surrender')
        and not exists (select 1 from madzone.game_removed_stages m
          where m.game_id = a.game_id and m.stage_position = a.stage_position)
    )),
    'eCodes', coalesce(sum(r.e_codes), 0),
    'eGames', count(*) filter (where r.e_codes > 0),
    'maxClasses', coalesce(max(r.classes), 0),
    'maxECodes', coalesce(max(r.e_codes), 0),
    'maxBonusCodes', coalesce(max(r.bonuses), 0),
    'classicFinishes', count(*) filter (where r.place > 0 and d.payload->>'gameFormat' = 'classic'),
    'sprintFinishes', count(*) filter (where r.place > 0 and d.payload->>'gameFormat' = 'sprint'),
    -- The primary key of room_finds credits exactly one finder per crew and code.
    -- Expose only a lifetime 0/1 flag, never the secret code or its location.
    'shumSignals', least(1, count(*) filter (where r.codes > 0 and exists (
      select 1 from madzone.room_finds f
      join madzone.game_codes c on c.game_id = f.game_id and c.code = f.code
      where f.game_id = r.game_id and f.team_id = r.team_id and f.player_id = p_player
        and f.code = upper(btrim(jsonb_path_query_first(d.payload,
          '$.stages[*].codes[*] ? (@.isShumSignal == true).value') #>> '{}') collate "C")
        and not exists (select 1 from madzone.game_removed_stages m
          where m.game_id = c.game_id and m.stage_position = c.stage_position)
    ))),
    'finishCities', count(distinct r.city_slug) filter (where r.place > 0),
    'guestFinishes', count(*) filter (where r.place > 0 and r.is_guest),
    'cleanFinishes', count(*) filter (where r.place > 0
      and not exists (select 1 from madzone.game_stage_actions a
        where a.game_id = r.game_id and a.team_id = r.team_id and a.kind in ('skip_code', 'surrender'))
      and not exists (select 1 from madzone.game_stage_relief relief
        where relief.game_id = r.game_id and relief.team_id = r.team_id)
      and not exists (select 1 from madzone.game_audit_events e
        where e.game_id = r.game_id and e.team_id = r.team_id and e.kind = 'incident_skip')),
    'pairedFinishes', count(*) filter (where r.place > 0 and (r.codes > 0 or r.riddles > 0) and exists (
      select 1 from madzone.player_game_contributions other
      where other.game_id = r.game_id and other.team_id = r.team_id and other.player_id <> p_player
        and ((r.codes > 0 and other.riddles > 0) or (r.riddles > 0 and other.codes > 0))
    ))
  )
  from madzone.player_game_contributions r
  left join madzone.game_drafts d on d.game_id = r.game_id and d.review_state = 'approved' and d.moderated_at is null
  where r.player_id = p_player;
$$;
