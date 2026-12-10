import { playerIsReady } from "@/lib/player-identity";
import { playerNotifications } from "@/lib/player-notifications";
import { playerSession } from "@/lib/supabase/profile-session";

export async function GET(request: Request) {
  const session = await playerSession();
  const headers = { "Cache-Control": "private, no-store" };
  if (!session) return Response.json(null, { status: 401, headers });
  if (session.error) return Response.json(null, { status: 503, headers });
  if (!playerIsReady(session.profile)) return Response.json(null, { status: 403, headers });
  const { invites, error } = await playerNotifications(session.supabase,
    AbortSignal.any([request.signal, AbortSignal.timeout(3200)]));
  if (error) return Response.json(null, { status: 503, headers });
  return Response.json({ invites: invites.slice(0, 12).map(({ id, teamName }) => ({ id, teamName })) }, { headers });
}
