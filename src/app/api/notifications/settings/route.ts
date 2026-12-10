import { randomUUID } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { commandNoticeChannels } from "@/lib/command-notice-delivery";
import { authCookieOptions } from "@/lib/config";
import { gamePushDeviceCookie, gamePushSubscription } from "@/lib/game-web-push";
import { isGameId } from "@/lib/game-registration";
import { playerIsReady } from "@/lib/player-identity";
import { playerSession } from "@/lib/supabase/profile-session";

const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: NextRequest) {
  const fetchSite = request.headers.get("sec-fetch-site");
  const host = request.headers.get("host");
  const sameOrigin = fetchSite === "same-origin" || !fetchSite && host &&
    request.headers.get("origin") === `${request.nextUrl.protocol}//${host}`;
  if (!sameOrigin) return Response.json(null, { status: 403, headers });
  if (!request.headers.get("content-type")?.startsWith("application/json")) return Response.json(null, { status: 415, headers });

  const [session, body] = await Promise.all([playerSession(), request.json().catch(() => null)]);
  if (!session || body?.expectedPlayer !== session.userId) return Response.json(null, { status: 401, headers });
  if (session.error) return Response.json(null, { status: 503, headers });
  if (!playerIsReady(session.profile)) return Response.json(null, { status: 403, headers });

  const { channel, enabled } = body;
  if (!["editorial", "push", "telegram"].includes(channel) || typeof enabled !== "boolean") {
    return Response.json(null, { status: 422, headers });
  }
  const available = commandNoticeChannels();
  if (enabled && (channel === "push" && !available.push || channel === "telegram" && !available.telegram)) {
    return Response.json(null, { status: 503, headers });
  }
  const cookie = request.cookies.get(gamePushDeviceCookie)?.value;
  const subscription = channel === "push" && enabled ? gamePushSubscription(body.subscription) : null;
  if (channel === "push" && enabled && !subscription) return Response.json(null, { status: 422, headers });
  const device = isGameId(cookie) ? cookie : subscription ? randomUUID() : null;
  if (channel === "push" && !enabled && !device) return Response.json({ enabled }, { headers });
  const { data, error } = await session.supabase.rpc("set_player_notice_preference", {
    channel, enabled, device: device ?? undefined, subscription_url: subscription?.endpoint,
    subscription_key: subscription?.keys.p256dh, subscription_auth: subscription?.keys.auth,
  }).abortSignal(AbortSignal.timeout(3500));
  if (error || !data) return Response.json(null, { status: error ? 503 : 409, headers });
  const response = NextResponse.json({ enabled }, { headers });
  if (subscription && device && device !== cookie) {
    response.cookies.set(gamePushDeviceCookie, device, { ...authCookieOptions, maxAge: 31536000 });
  }
  return response;
}
