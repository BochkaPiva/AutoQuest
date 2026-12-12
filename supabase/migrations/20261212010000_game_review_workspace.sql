-- The review queue and inbox share the same active permissions, including for the author.
create function madzone.pending_game_reviews() returns setof madzone.game_drafts
language sql stable set search_path = '' as $$
  select d.* from madzone.game_drafts d
  where d.review_state = 'pending' and d.moderated_at is null
    and (madzone.is_platform_owner() or madzone.is_city_game_reviewer(d.city_slug));
$$;
revoke all on function madzone.pending_game_reviews() from public, anon, authenticated;

create function public.game_draft_review_preview(draft uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform madzone.require_player_profile();
  return (
    select jsonb_build_object('id', d.id, 'city', d.city_slug, 'title', d.payload->>'title',
      'version', d.version, 'status', d.review_state, 'gameId', d.game_id, 'updatedAt', d.updated_at,
      'payload', d.payload, 'canDecide', madzone.is_city_game_reviewer(d.city_slug))
    from madzone.pending_game_reviews() d where d.id = draft
  );
end;
$$;
revoke all on function public.game_draft_review_preview(uuid) from public, anon, authenticated;
grant execute on function public.game_draft_review_preview(uuid) to authenticated;

create table madzone.game_review_reads (
  draft_id uuid not null references madzone.game_drafts(id) on delete cascade,
  version integer not null,
  player_id uuid not null references public.profiles(id) on delete cascade,
  primary key (draft_id, version, player_id)
);
alter table madzone.game_review_reads enable row level security;

CREATE OR REPLACE FUNCTION madzone.decide_game_draft(p_draft uuid, p_version integer, decision text, p_note text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := (select auth.uid());
  item madzone.game_drafts;
  factor uuid := madzone.admin_mfa_factor(false);
  note text := nullif(btrim(p_note),'');
begin
  perform madzone.require_player_profile();
  if (decision is null or decision not in ('approved','changes_requested','rejected')) or p_version is null then raise exception 'invalid_decision'; end if;
  select * into item from madzone.game_drafts where id = p_draft and moderated_at is null for update;
  if not found then
    raise exception using errcode = '42501', message = 'city_review_forbidden';
  end if;
  perform 1 from madzone.city_admins a where a.city_slug = item.city_slug and a.player_id = actor
    and a.factor_id = factor and madzone.assignment_active(a.expires_at) for share;
  if not found then raise exception using errcode = '42501', message = 'city_review_forbidden'; end if;
  if factor is distinct from madzone.admin_mfa_factor(true) then
    raise exception using errcode = '42501', message = 'fresh_mfa_required';
  end if;
  if item.review_state = decision and item.version = p_version + (case when decision = 'approved' then 0 else 1 end) then return 'ok'; end if;
  if item.review_state is distinct from 'pending' then raise exception 'decision_already_made'; end if;
  if item.version <> p_version then raise exception 'builder_conflict'; end if;
  if decision = 'approved' then
    update madzone.games set published = true where id = item.game_id and city_slug = item.city_slug
      and registration_closes_at > clock_timestamp();
    if not found then raise exception 'builder_invalid_schedule'; end if;
    insert into madzone.game_operators(game_id,user_id) values (item.game_id,item.author_id) on conflict do nothing;
    update madzone.game_drafts set review_state = decision where id = p_draft;
  else
    if note is null or char_length(note) not between 3 and 300 then raise exception 'reason_required'; end if;
    update madzone.game_drafts set game_id = null, review_state = decision, review_note = note,
      version = version + 1, updated_at = statement_timestamp() where id = p_draft;
    delete from madzone.games where id = item.game_id;
  end if;
  insert into madzone.platform_moderation_log(request_id, actor_id, subject_id, subject, action, reason)
  values (gen_random_uuid(), actor, p_draft, coalesce(item.payload ->> 'title',''), 'game_' || decision, note);
  return 'ok';
end;
$function$;

create or replace function public.player_notice_feed() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform madzone.require_player_profile();
  return (with published as (
    select n.id, n.sent_at, r.player_id, r.read_at
    from madzone.notice_receipts r join madzone.command_notices n on n.id = r.notice_id
    where r.player_id = (select auth.uid()) and n.sent_at is not null
    order by n.sent_at desc, n.id limit 100
  ), inbox as (
    select d.updated_at as sent_at, d.id,
      jsonb_build_object('id', d.id, 'title', 'Игра на согласовании',
        'body', concat(c.name, ' · ', d.payload->>'title'),
        'path', '/operations/admin?section=game_review&city=' || d.city_slug || '&item=' || d.id,
        'sentAt', d.updated_at, 'read', r.draft_id is not null, 'scope', 'game_review') as notice
    from madzone.pending_game_reviews() d
    join madzone.cities c on c.slug = d.city_slug
    left join madzone.game_review_reads r on r.draft_id = d.id and r.version = d.version
      and r.player_id = (select auth.uid())
    union all
    select r.sent_at, r.id,
      jsonb_build_object('id', n.id, 'title', n.title, 'body', n.body, 'path', madzone.notice_path(n),
        'sentAt', r.sent_at, 'read', r.read_at is not null, 'scope', n.scope)
    from published r join madzone.command_notices n on n.id = r.id
    where (n.scope in ('platform','city')
      and coalesce((select p.editorial from madzone.notice_preferences p where p.player_id = r.player_id), true)
      or n.scope not in ('platform','city') and exists (
        select 1 from madzone.game_starters s where s.game_id = n.game_id and s.player_id = r.player_id
          and not exists (select 1 from madzone.game_disqualifications d where d.game_id = s.game_id and d.team_id = s.team_id)))
      and (n.game_id is null or exists (select 1 from madzone.games g where g.id = n.game_id and g.published and g.moderated_at is null))
  )
  select coalesce(jsonb_agg(notice order by sent_at desc, id), '[]'::jsonb)
  from (select * from inbox order by sent_at desc, id limit 100) recent);
end;
$$;

create or replace function public.mark_player_notice_read(notice uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update madzone.notice_receipts r set read_at = coalesce(r.read_at, statement_timestamp())
  where r.notice_id = notice and r.player_id = (select auth.uid());
  insert into madzone.game_review_reads(draft_id, version, player_id)
  select d.id, d.version, (select auth.uid())
  from madzone.pending_game_reviews() d where d.id = notice
  on conflict do nothing;
end;
$$;
