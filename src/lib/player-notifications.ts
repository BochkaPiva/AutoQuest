import "server-only";
import type { requirePlayer } from "@/lib/supabase/profile-session";
import type { PlayerNotice } from "@/lib/command-notifications";

type PlayerClient = Awaited<ReturnType<typeof requirePlayer>>["supabase"];
export type CrewInviteNotification = { id: string; teamName: string };

export async function playerNotifications(supabase: PlayerClient, signal?: AbortSignal) {
  const crew = supabase.rpc("team_workspace");
  const feed = supabase.rpc("player_notice_feed");
  const [teams, notices] = await Promise.all([signal ? crew.abortSignal(signal) : crew, signal ? feed.abortSignal(signal) : feed]);
  const invites = (teams.data as { invites?: CrewInviteNotification[] } | null)?.invites ?? [];
  return { invites, notices: (notices.data ?? []) as PlayerNotice[], error: teams.error ?? notices.error };
}
