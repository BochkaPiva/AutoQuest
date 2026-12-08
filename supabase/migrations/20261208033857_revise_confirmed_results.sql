create table madzone.game_result_revisions (
  game_id uuid references madzone.game_routes(game_id) on delete restrict,
  request_id uuid,
  actor_id uuid references public.profiles(id) on delete set null,
  reason text not null,
  snapshot jsonb not null,
  standings jsonb not null,
  opened_at timestamptz not null default now(),
  primary key (game_id, request_id)
);
create index game_result_revisions_actor_idx on madzone.game_result_revisions(actor_id);
alter table madzone.game_result_revisions enable row level security;
revoke all on madzone.game_result_revisions from public, anon, authenticated;

alter table madzone.game_audit_events drop constraint game_audit_events_kind_check;
alter table madzone.game_audit_events add constraint game_audit_events_kind_check check (kind in (
  'start', 'pause', 'resume', 'finish', 'announce', 'code_accepted', 'code_bonus', 'code_incorrect',
  'code_duplicate', 'code_stage_changed', 'code_paused', 'code_ended', 'stage_opened', 'team_finished',
  'roster_locked', 'hint_opened', 'riddle_solved', 'riddle_incorrect', 'code_riddle_required', 'results_confirmed',
  'incident_unlock', 'incident_skip', 'incident_credit', 'incident_time', 'incident_disqualify', 'incident_reinstate',
  'results_reopened'
));

create function madzone.reopen_game_results(p_game uuid, p_version integer, p_request uuid, p_reason text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  reason text := nullif(btrim(p_reason, E' \t\r\n'), '');
  previous madzone.game_result_revisions;
  snapshot madzone.game_result_snapshots;
  current_version integer;
begin
  perform madzone.require_player_profile();
  if p_request is null or reason is null or char_length(reason) > 400 then return 'invalid'; end if;
  if not madzone.is_game_operator(p_game) then return 'forbidden'; end if;
  perform 1 from madzone.game_routes where game_id = p_game for update;
  if not found then return 'unavailable'; end if;
  perform 1 from madzone.game_operators where game_id = p_game and user_id = actor for key share;
  if not found then return 'forbidden'; end if;
  select * into previous from madzone.game_result_revisions where game_id = p_game and request_id = p_request;
  if found then
    return case when previous.actor_id = actor and previous.reason = reason then 'ok' else 'invalid' end;
  end if;

  select * into snapshot from madzone.game_result_snapshots where game_id = p_game;
  if not found then return 'already_open'; end if;
  select coalesce((select version from madzone.game_run_control where game_id = p_game), 0) into current_version;
  if snapshot.version is distinct from p_version or current_version <> snapshot.version then return 'stale'; end if;
  insert into madzone.game_result_revisions (game_id, request_id, actor_id, reason, snapshot, standings)
  values (p_game, p_request, actor, reason, to_jsonb(snapshot),
    coalesce((select jsonb_agg(to_jsonb(t) order by t.place, t.team_name, t.team_id)
      from madzone.game_result_teams t where t.game_id = p_game), '[]'::jsonb));
  delete from madzone.game_result_teams where game_id = p_game;
  delete from madzone.game_result_snapshots where game_id = p_game;
  insert into madzone.game_run_control (game_id, started_at, version)
    values (p_game, snapshot.started_at, current_version + 1)
  on conflict (game_id) do update set version = excluded.version;
  perform madzone.record_game_audit(p_game, 'results_reopened', null, actor, null, p_message => reason);
  return 'ok';
end;
$$;

create function public.reopen_game_results(game uuid, version integer, request_id uuid, reason text)
returns text language sql set search_path = ''
as $$ select madzone.reopen_game_results(game, version, request_id, reason); $$;

revoke execute on function madzone.reopen_game_results(uuid, integer, uuid, text),
  public.reopen_game_results(uuid, integer, uuid, text) from public, anon, authenticated;
grant execute on function madzone.reopen_game_results(uuid, integer, uuid, text),
  public.reopen_game_results(uuid, integer, uuid, text) to authenticated;
