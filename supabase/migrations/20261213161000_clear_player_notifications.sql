-- Dismissing an invite in the inbox must not answer it in the team workspace.
alter table madzone.team_invites add column notice_dismissed_at timestamptz;

create function public.player_notification_inbox() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform madzone.require_player_profile();
  return (
    with visible as materialized (select * from madzone.visible_player_notices())
    select jsonb_build_object(
      'invites', coalesce((
        select jsonb_agg(jsonb_build_object('id', i.id, 'teamName', t.name) order by i.created_at desc, i.id)
        from madzone.team_invites i join madzone.teams t on t.id = i.team_id
        where i.invitee_id = (select auth.uid()) and i.status = 'pending' and i.notice_dismissed_at is null
      ), '[]'::jsonb),
      'notices', coalesce((
        select jsonb_agg(n.notice order by n.sent_at desc, n.id)
        from (select * from visible order by sent_at desc, id limit 100) n
      ), '[]'::jsonb),
      -- Snapshot even older receipts, so clearing the list doesn't reveal another page.
      'receiptIds', coalesce((select jsonb_agg(id) from visible), '[]'::jsonb)
    )
  );
end;
$$;

create function public.clear_player_notifications(receipts uuid[], invites uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform madzone.require_player_profile();
  update madzone.notice_receipts r set dismissed_at = statement_timestamp()
    where r.player_id = (select auth.uid()) and r.dismissed_at is null and r.notice_id = any(receipts)
      and r.notice_id in (select v.id from madzone.visible_player_notices() v);
  update madzone.team_invites i set notice_dismissed_at = statement_timestamp()
    where i.invitee_id = (select auth.uid()) and i.status = 'pending'
      and i.notice_dismissed_at is null and i.id = any(invites);
end;
$$;

revoke all on function public.player_notification_inbox(), public.clear_player_notifications(uuid[],uuid[])
  from public, anon, authenticated;
grant execute on function public.player_notification_inbox(), public.clear_player_notifications(uuid[],uuid[])
  to authenticated;
