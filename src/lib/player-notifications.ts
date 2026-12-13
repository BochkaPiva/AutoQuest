import "server-only";
import type { requirePlayer } from "@/lib/supabase/profile-session";
import type { PlayerNotice } from "@/lib/command-notifications";

type PlayerClient = Awaited<ReturnType<typeof requirePlayer>>["supabase"];
export type CrewInviteNotification = { id: string; teamName: string };
export type NotificationSnapshot = { player: string; inviteIds: string[]; receiptIds: string[] };
type Inbox = { invites: CrewInviteNotification[]; notices: PlayerNotice[]; receiptIds: string[] };

export async function playerNotifications(supabase: PlayerClient, signal?: AbortSignal) {
  const query = supabase.rpc("player_notification_inbox");
  const { data, error } = await (signal ? query.abortSignal(signal) : query);
  const inbox = data as Inbox | null;
  return { invites: inbox?.invites ?? [], notices: inbox?.notices ?? [], receiptIds: inbox?.receiptIds ?? [], error };
}
