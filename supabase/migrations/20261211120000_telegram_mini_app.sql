create function public.telegram_mini_player(p_chat bigint) returns uuid
language sql stable security definer set search_path = ''
as $$
  select c.player_id
  from madzone.telegram_connections c
  join public.profiles p on p.id = c.player_id
  join auth.users u on u.id = c.player_id
  where c.chat_id = p_chat and p.nickname is not null and p.home_city is not null
    and not coalesce(u.is_anonymous, false)
    and (u.banned_until is null or u.banned_until <= statement_timestamp())
    and u.deleted_at is null;
$$;

create function public.telegram_mini_catalog(p_chat bigint, p_player uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('homeCity', p.home_city, 'games', madzone.game_catalog(null, null, null),
    'joined', coalesce((
      select jsonb_agg(s.game_id order by s.game_id)
      from madzone.game_starters s
      join madzone.game_entries e on e.game_id = s.game_id and e.team_id = s.team_id and e.locked_at is not null
      join madzone.games g on g.id = s.game_id and g.published and g.moderated_at is null
      join lateral madzone.game_clock(s.game_id, statement_timestamp()) clock on clock.phase in ('active', 'paused')
      where s.player_id = p.id
    ), '[]'::jsonb))
  from public.profiles p
  where p.id = p_player and p.id = public.telegram_mini_player(p_chat);
$$;

create function public.telegram_mini_room(p_chat bigint, p_player uuid, p_game uuid, p_action text, p_args jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  original_claims text := current_setting('request.jwt.claims', true);
  phase text;
  stage integer := (p_args ->> 'stage')::integer;
  purpose text := p_args ->> 'purpose';
  medium uuid := (p_args ->> 'medium')::uuid;
  hint uuid := (p_args ->> 'hint')::uuid;
  result jsonb;
begin
  if p_player is null or p_player is distinct from public.telegram_mini_player(p_chat) then
    raise insufficient_privilege;
  end if;

  select clock.phase into phase
  from madzone.game_starters s
  join madzone.game_entries e on e.game_id = s.game_id and e.team_id = s.team_id and e.locked_at is not null
  join madzone.games g on g.id = s.game_id and g.published and g.moderated_at is null
  join lateral madzone.game_clock(s.game_id, statement_timestamp()) clock on clock.started_at is not null
  where s.game_id = p_game and s.player_id = p_player;

  if phase is null or phase = 'waiting' or (p_action = 'enter' and phase not in ('active', 'paused')) then
    raise insufficient_privilege;
  end if;

  -- An already-open room receives the timer and verdict from the same functions as the website.
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', p_player, 'role', 'authenticated', 'aal', 'aal1', 'is_anonymous', false)::text, true);

  case p_action
    when 'enter' then result := public.game_room(p_game);
    when 'game_room' then result := public.game_room(p_game);
    when 'game_room_history' then result := public.game_room_history(p_game);
    when 'game_room_history_media' then result := public.game_room_history_media(p_game, stage, purpose, medium);
    when 'game_media_room' then result := public.game_media_room(p_game, stage, purpose);
    when 'game_media_stream' then result := public.game_media_stream(p_game, stage, purpose, medium);
    when 'game_sequenced_hint_media' then result := public.game_sequenced_hint_media(p_game, stage, hint, medium);
    when 'open_game_room_hint' then result := to_jsonb(public.open_game_room_hint(p_game, stage));
    when 'open_sequenced_stage_hint' then result := to_jsonb(public.open_sequenced_stage_hint(p_game, stage, hint));
    when 'game_stage_respond' then result := public.game_stage_respond(p_game, stage, p_args ->> 'action', (p_args ->> 'request_id')::uuid);
    when 'submit_game_room_riddle' then result := public.submit_game_room_riddle(p_game, stage, p_args ->> 'answer');
    when 'submit_game_room_code' then result := public.submit_game_room_code(p_game, stage, p_args ->> 'code');
    when 'set_game_telegram_preference' then result := public.set_game_telegram_preference(p_game, (p_args ->> 'enabled')::boolean);
    else raise insufficient_privilege;
  end case;
  perform set_config('request.jwt.claims', coalesce(nullif(original_claims, ''), '{}'), true);
  return result;
end;
$$;

revoke execute on function public.telegram_mini_player(bigint),
  public.telegram_mini_catalog(bigint, uuid),
  public.telegram_mini_room(bigint, uuid, uuid, text, jsonb) from public, anon, authenticated;

grant execute on function public.telegram_mini_player(bigint),
  public.telegram_mini_catalog(bigint, uuid),
  public.telegram_mini_room(bigint, uuid, uuid, text, jsonb) to service_role;
