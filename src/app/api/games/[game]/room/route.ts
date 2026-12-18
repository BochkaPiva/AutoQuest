import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { authCookieOptions } from "@/lib/config";
import { gameNoticeDeliveryReady, queueGameNoticeDelivery } from "@/lib/game-notice-delivery";
import { gamePushDeviceCookie, gamePushPublicKey, gamePushSubscription } from "@/lib/game-web-push";
import { normalizeRoomCode } from "@/lib/game-code";
import { isGameId } from "@/lib/game-registration";
import { validRiddleAnswer } from "@/lib/game-riddle";
import { type RoomSubmissionReply } from "@/lib/live-game-room";
import { serverSupabase } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database";
import { miniRoomRpc, readMiniSession, type MiniRpcAction } from "@/lib/telegram-mini-server";

type RoomContext = { params: Promise<{ game: string }> };

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

type GameRpc = Pick<Database["public"]["Functions"], Exclude<MiniRpcAction, "enter"> | "set_game_push_preference">;
type RoomRpc = <Name extends keyof GameRpc>(name: Name, args: GameRpc[Name]["Args"]) =>
  PromiseLike<{ data: unknown; error: { code: string } | null }>;

async function roomSession(request: Request, context: RoomContext) {
  const { game } = await context.params;
  if (!isGameId(game)) return { failure: reply({ error: "not_found" }, 404) };
  if (new URL(request.url).searchParams.get("mini") === "1") {
    const mini = await readMiniSession();
    if (!mini) return { failure: reply({ error: "sign_in" }, 401) };
    const rpc: RoomRpc = (name, args) => name === "set_game_push_preference"
      ? Promise.resolve({ data: null, error: { code: "42501" } }) : miniRoomRpc(mini, game, name, args);
    return { game, player: mini.player, mini: true, rpc };
  }
  const supabase = await serverSupabase();
  if (!supabase) return { failure: reply({ error: "unavailable" }, 503) };
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims.sub || data.claims.is_anonymous === true) return { failure: reply({ error: "sign_in" }, 401) };
  const rpc: RoomRpc = (name, args) => supabase.rpc(name, args);
  return { game, player: data.claims.sub, mini: false, rpc };
}

export async function GET(request: Request, context: RoomContext) {
  const session = await roomSession(request, context);
  if (session.failure) return session.failure;
  const expected = request.headers.get("x-madzone-player");
  if (expected !== null && expected !== session.player) return reply({ error: "sign_in" }, 401);
  const query = new URL(request.url).searchParams;
  const { data, error } = await session.rpc(query.has("standings") ? "game_results_workspace"
    : query.has("history") ? "game_room_history" : "game_room", { game: session.game });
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

  const session = await roomSession(request, context);
  if (session.failure) return session.failure;

  const body = await request.json().catch(() => null);
  if (body?.expectedPlayer !== undefined && body.expectedPlayer !== session.player) {
    return reply({ error: "sign_in" }, 401);
  }
  if (session.mini && (body?.action === "push_device" || body?.action === "push_preference"))
    return reply({ error: "forbidden" }, 403);
  if (body?.action === "push_device") {
    if (!gamePushPublicKey()) return reply({ error: "unavailable" }, 503);
    const response = new NextResponse(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
    const device = request.cookies.get(gamePushDeviceCookie)?.value;
    if (!device || !isGameId(device)) response.cookies.set(gamePushDeviceCookie, randomUUID(), { ...authCookieOptions, maxAge: 31536000 });
    return response;
  }
  if (body?.action === "push_preference") {
    if (typeof body.enabled !== "boolean") return reply({ error: "format" }, 422);
    const subscription = body.enabled ? gamePushSubscription(body.subscription) : null;
    if (body.enabled && !gamePushPublicKey()) return reply({ error: "unavailable" }, 503);
    if (body.enabled && !subscription) return reply({ error: "format" }, 422);
    const device = request.cookies.get(gamePushDeviceCookie)?.value;
    if (!device || !isGameId(device)) return reply({ error: "push_device" }, 409);
    const { data, error } = await session.rpc("set_game_push_preference", {
      game: session.game, device, enabled: body.enabled,
      subscription_url: subscription?.endpoint, subscription_key: subscription?.keys.p256dh,
      subscription_auth: subscription?.keys.auth,
    });
    if (error || !data) return error && error.code !== "42501" ? reply({ error: "unavailable" }, 503) : reply({ error: "forbidden" }, 403);
    return reply({ enabled: body.enabled });
  }
  if (body?.action === "telegram_preference") {
    if (typeof body.enabled !== "boolean") return reply({ error: "format" }, 422);
    if (body.enabled && !gameNoticeDeliveryReady()) return reply({ error: "unavailable" }, 503);
    const { data, error } = await session.rpc("set_game_telegram_preference", { game: session.game, enabled: body.enabled });
    if (error || !data) return error && error.code !== "42501" ? reply({ error: "unavailable" }, 503) : reply({ error: "forbidden" }, 403);
    return reply(data);
  }
  const stage = body?.stage;
  if (!Number.isInteger(stage) || stage < 1 || stage > 99) return reply({ result: "format", room: null });
  if (body.action === "story") {
    if (body.expectedPlayer !== session.player || !isGameId(body.item)) return reply({ result: "invalid" }, 400);
    const { data, error } = await session.rpc("use_story_item", { game: session.game, stage, item: body.item });
    return error ? reply({ error: "unavailable" }, error.code === "42501" ? 403 : 503) : reply(data);
  }
  if (body.action === "channel") {
    const { operation, version, answer } = body;
    if (body.expectedPlayer !== session.player || typeof operation !== "string"
      || !/^(?:first|second|answer|leave|(?:join|leave|answer):(?:[1-9]|1\d|20))$/.test(operation)
      || !Number.isSafeInteger(version) || typeof answer !== "string" || answer.length > 80)
      return reply({ result: "invalid" }, 400);
    const { data, error } = await session.rpc("game_second_channel", { game: session.game, stage, operation, version, answer });
    return error ? reply({ error: "unavailable" }, error.code === "42501" ? 403 : 503) : reply(data);
  }
  if (body?.action === "hint") {
    const hint = body.hint;
    if (hint !== undefined && !isGameId(hint)) return reply({ opened: false }, 422);
    const { data, error } = hint
      ? await session.rpc("open_sequenced_stage_hint", { game: session.game, stage, hint })
      : await session.rpc("open_game_room_hint", { game: session.game, stage });
    if (error) return reply({ error: "unavailable" }, 503);
    return data ? reply({ opened: true }) : reply({ opened: false }, 409);
  }
  if (body?.action === "complete" || body?.action === "skip_code" || body?.action === "surrender") {
    if (!isGameId(body.requestId)) return reply({ result: "format", room: null });
    const { data, error } = await session.rpc("game_stage_respond",
      { game: session.game, stage, action: body.action, request_id: body.requestId });
    if (error || !data) return error?.code === "42501" ? reply({ error: "forbidden" }, 403) : reply({ error: "unavailable" }, 503);
    if ((data as { result?: string }).result === "ok" && body.action !== "skip_code") queueGameNoticeDelivery();
    return reply(data);
  }
  let submission;
  if (body?.action === "riddle") {
    const answer = typeof body.answer === "string" ? body.answer : "";
    if (!validRiddleAnswer(answer)) return reply({ result: "format", room: null });
    submission = await session.rpc("submit_game_room_riddle", { game: session.game, stage, answer });
  } else {
    const code = typeof body?.code === "string" ? normalizeRoomCode(body.code) : null;
    if (!code) return reply({ result: "format", room: null });
    submission = await session.rpc("submit_game_room_code", { game: session.game, stage, code });
  }
  const { data, error } = submission;
  if (error || !data) return error?.code === "42501" ? reply({ error: "forbidden" }, 403) : reply({ error: "unavailable" }, 503);
  const result = data as RoomSubmissionReply;
  if (result.result === "point_opened" || result.result === "gate_passed" || (result.result === "accepted" &&
    (result.room?.phase === "finished" || result.room?.stage?.position !== stage))) queueGameNoticeDelivery();
  return result.result === "forbidden" ? reply({ error: "forbidden" }, 403) : reply(result);
}
