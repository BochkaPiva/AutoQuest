import type { NextRequest } from "next/server";
import { normalizeGameCode } from "@/lib/game-code";
import { isGameId } from "@/lib/game-registration";
import { type CodeReply } from "@/lib/live-game-room";
import { serverSupabase } from "@/lib/supabase/server";

type RoomContext = { params: Promise<{ game: string }> };

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function roomSession(context: RoomContext) {
  const { game } = await context.params;
  if (!isGameId(game)) return { failure: reply({ error: "not_found" }, 404) };
  const supabase = await serverSupabase();
  if (!supabase) return { failure: reply({ error: "unavailable" }, 503) };
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims.sub) return { failure: reply({ error: "sign_in" }, 401) };
  return { game, supabase };
}

export async function GET(_request: Request, context: RoomContext) {
  const session = await roomSession(context);
  if (session.failure) return session.failure;
  const { data, error } = await session.supabase.rpc("game_room", { game: session.game });
  if (error) return error.code === "42501" ? reply({ error: "forbidden" }, 403) : reply({ error: "unavailable" }, 503);
  return data ? reply(data) : reply({ error: "forbidden" }, 403);
}

export async function POST(request: NextRequest, context: RoomContext) {
  const fetchSite = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  const sameOrigin = fetchSite === "same-origin"
    || (!fetchSite && host && origin === `${request.nextUrl.protocol}//${host}`);
  if (!sameOrigin) return reply({ error: "forbidden" }, 403);
  if (!request.headers.get("content-type")?.startsWith("application/json")) return reply({ error: "format" }, 415);

  const session = await roomSession(context);
  if (session.failure) return session.failure;

  const body = await request.json().catch(() => null);
  const stage = body?.stage;
  if (!Number.isInteger(stage) || stage < 1 || stage > 99) return reply({ result: "format", room: null });
  if (body?.action === "hint") {
    const { data, error } = await session.supabase.rpc("open_game_room_hint", { game: session.game, stage });
    if (error) return reply({ error: "unavailable" }, 503);
    return data ? reply({ opened: true }) : reply({ opened: false }, 409);
  }
  const code = typeof body?.code === "string" ? normalizeGameCode(body.code) : null;
  if (!code) return reply({ result: "format", room: null });
  const { data, error } = await session.supabase.rpc("submit_game_room_code", { game: session.game, stage, code });
  if (error || !data) return error?.code === "42501" ? reply({ error: "forbidden" }, 403) : reply({ error: "unavailable" }, 503);
  const result = data as CodeReply;
  return result.result === "forbidden" ? reply({ error: "forbidden" }, 403) : reply(result);
}
