import { NextResponse, type NextRequest } from "next/server";
import { authCookieOptions, siteOrigin } from "@/lib/config";
import { makeMiniSession, miniBotToken, miniInitLimit, miniSessionName, miniSessionTtl, verifyMiniLaunch } from "@/lib/telegram-mini-server";
import { isGameId } from "@/lib/game-registration";
import { telegramServiceClient } from "@/lib/telegram-server";

function reply(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  const host = request.headers.get("host") ?? "";
  const origin = siteOrigin() ?? (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? `http://${host}` : null);
  if (!origin || request.headers.get("origin") !== origin || host !== new URL(origin).host ||
    (request.headers.has("sec-fetch-site") && request.headers.get("sec-fetch-site") !== "same-origin")) {
    return reply({ error: "forbidden" }, 403);
  }
  if (!request.headers.get("content-type")?.startsWith("text/plain")) return reply({ error: "format" }, 415);
  if (Number(request.headers.get("content-length")) > miniInitLimit) return reply({ error: "format" }, 413);
  const token = miniBotToken();
  const service = telegramServiceClient();
  if (!token || !service) return reply({ error: "unavailable" }, 503);
  const cookie = new URL(origin).protocol === "https:"
    ? { ...authCookieOptions, secure: true, sameSite: "none", partitioned: true } as const
    : authCookieOptions;
  const raw = await request.text().catch(() => "");
  const identity = verifyMiniLaunch(raw, token);
  if (!identity) {
    const response = reply({ error: "expired" }, 401);
    response.cookies.set(miniSessionName, "", { ...cookie, maxAge: 0 });
    return response;
  }
  const { data, error } = await service.rpc("telegram_mini_player", { p_chat: identity.chat })
    .abortSignal(AbortSignal.timeout(5500));
  if (error) return reply({ error: "unavailable" }, 503);
  if (!isGameId(data)) {
    const response = reply({ error: "unlinked" }, 403);
    response.cookies.set(miniSessionName, "", { ...cookie, maxAge: 0 });
    return response;
  }

  const response = reply({ game: identity.game });
  response.cookies.set(miniSessionName, makeMiniSession(data, identity.chat, token), {
    ...cookie, maxAge: miniSessionTtl,
  });
  return response;
}
