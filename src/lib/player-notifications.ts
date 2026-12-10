import "server-only";
import type { requirePlayer } from "@/lib/supabase/profile-session";

type PlayerClient = Awaited<ReturnType<typeof requirePlayer>>["supabase"];
export type CrewInviteNotification = { id: string; teamName: string };

export async function playerNotifications(supabase: PlayerClient, signal?: AbortSignal) {
  const query = supabase.rpc("team_workspace");
  const { data, error } = await (signal ? query.abortSignal(signal) : query);
  const invites = (data as { invites?: CrewInviteNotification[] } | null)?.invites ?? [];
  return { invites, error };
}
