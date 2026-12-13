import { playerIsReady } from "@/lib/player-identity";
import { playerNotifications } from "@/lib/player-notifications";
import { playerSession } from "@/lib/supabase/profile-session";
import { isGameId } from "@/lib/game-registration";

export async function GET(request: Request) {
  const session = await playerSession();
  const headers = { "Cache-Control": "private, no-store" };
  if (!session) return Response.json(null, { status: 401, headers });
  if (session.error) return Response.json(null, { status: 503, headers });
  if (!playerIsReady(session.profile)) return Response.json(null, { status: 403, headers });
  const { invites, notices, receiptIds, error } = await playerNotifications(session.supabase,
    AbortSignal.any([request.signal, AbortSignal.timeout(3200)]));
  if (error) return Response.json(null, { status: 503, headers });
  return Response.json({ invites: invites.slice(0, 12), notices: notices.slice(0, 8),
    snapshot: { player: session.userId, receiptIds, inviteIds: invites.map(invite => invite.id) } }, { headers });
}

export async function POST(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite !== "same-origin" && (fetchSite || request.headers.get("origin") !== new URL(request.url).origin)) {
    return Response.json(null, { status: 403, headers });
  }
  if (!request.headers.get("content-type")?.startsWith("application/json")) return Response.json(null, { status: 415, headers });
  const [session, body] = await Promise.all([playerSession(), request.json().catch(() => null)]);
  if (!session || session.error || !playerIsReady(session.profile)) return Response.json(null, { status: 403, headers });
  if (body?.action === "clear") {
    if (body.player !== session.userId) return Response.json(null, { status: 403, headers });
    const { receiptIds, inviteIds } = body;
    if (!Array.isArray(receiptIds) || !receiptIds.every(isGameId) || !Array.isArray(inviteIds) || !inviteIds.every(isGameId)) {
      return Response.json(null, { status: 422, headers });
    }
    const { error } = await session.supabase.rpc("clear_player_notifications", { receipts: receiptIds, invites: inviteIds })
      .abortSignal(AbortSignal.timeout(3200));
    return new Response(null, { status: error ? 503 : 204, headers });
  }
  if (!isGameId(body?.id)) return Response.json(null, { status: 422, headers });
  const { error } = await session.supabase.rpc("mark_player_notice_read", { notice: body.id })
    .abortSignal(AbortSignal.timeout(2500));
  return new Response(null, { status: error ? 503 : 204, headers });
}
