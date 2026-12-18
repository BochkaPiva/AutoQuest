import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { isGameId } from "./game-registration";
import { telegramServiceClient } from "./telegram-server";
import { miniAppGame, type MiniCatalog } from "./telegram-mini";

const launchTtl = 5 * 60;
export const miniSessionTtl = 26 * 60 * 60;
export const miniSessionName = "madzone-mini-session";
export const miniInitLimit = 8192;

type MiniSession = { player: string; chat: number; expires: number };
const validChat = (id: unknown): id is number =>
  typeof id === "number" && Number.isSafeInteger(id) && id > 0 && id <= 4503599627370495;

export function miniBotToken() {
  return process.env.TELEGRAM_MINI_APP_ENABLED === "true" ? process.env.TELEGRAM_BOT_TOKEN : undefined;
}

function matchesDigest(value: string, digest: Buffer) {
  return /^[\da-f]{64}$/.test(value) && timingSafeEqual(Buffer.from(value, "hex"), digest);
}

export function verifyMiniLaunch(raw: string, token: string, now = Math.floor(Date.now() / 1000)) {
  if (!raw || Buffer.byteLength(raw, "utf8") > miniInitLimit) return null;
  const fields = new URLSearchParams(raw);
  if (new Set(fields.keys()).size !== fields.size) return null;
  const hash = fields.get("hash") ?? "";
  fields.delete("hash");
  fields.sort();
  const checks = Array.from(fields, ([name, value]) => `${name}=${value}`).join("\n");
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  if (!matchesDigest(hash, createHmac("sha256", secret).update(checks).digest())) return null;
  const date = fields.get("auth_date") ?? "";
  if (!/^\d{1,12}$/.test(date) || Number(date) < now - launchTtl || Number(date) > now + 30) return null;
  try {
    const user = JSON.parse(fields.get("user") ?? "null") as { id?: unknown; is_bot?: boolean } | null;
    return validChat(user?.id) && !user?.is_bot ? { chat: user.id, game: miniAppGame(fields.get("start_param")) } : null;
  } catch {
    return null;
  }
}

function sessionDigest(payload: string, token: string) {
  return createHmac("sha256", token).update(`madzone-mini-session-v1\n${payload}`).digest();
}

export function makeMiniSession(player: string, chat: number, token: string) {
  const session: MiniSession = { player, chat, expires: Math.floor(Date.now() / 1000) + miniSessionTtl };
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  return `${payload}.${sessionDigest(payload, token).toString("hex")}`;
}

export async function readMiniSession(): Promise<MiniSession | null> {
  const token = miniBotToken();
  if (!token) return null;
  const value = (await cookies()).get(miniSessionName)?.value;
  if (!value || value.length > 300) return null;
  const [payload, digest, extra] = value.split(".");
  if (!payload || !digest || extra !== undefined || !matchesDigest(digest, sessionDigest(payload, token))) return null;
  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as MiniSession | null;
    return session && isGameId(session.player) && validChat(session.chat) && Number.isInteger(session.expires)
      && session.expires > Date.now() / 1000 ? session : null;
  } catch {
    return null;
  }
}

export async function loadMiniCatalog(session: MiniSession) {
  const service = telegramServiceClient();
  if (!service) return { status: "unavailable" } as const;
  const { data, error } = await service.rpc("telegram_mini_catalog", { p_chat: session.chat, p_player: session.player })
    .abortSignal(AbortSignal.timeout(6000));
  if (error) return { status: "unavailable" } as const;
  return data ? { status: "ok", catalog: data as MiniCatalog } as const : { status: "unlinked" } as const;
}

export type MiniRpcAction = "enter" | "game_room" | "game_room_history" | "game_room_history_media" | "game_media_room"
  | "game_results_workspace"
  | "game_second_channel"
  | "use_story_item"
  | "game_media_stream" | "game_sequenced_hint_media" | "open_game_room_hint" | "open_sequenced_stage_hint"
  | "game_stage_respond" | "submit_game_room_riddle" | "submit_game_room_code" | "set_game_telegram_preference";

export async function miniRoomRpc(session: MiniSession, game: string, action: MiniRpcAction, args = {}) {
  const service = telegramServiceClient();
  if (!service) return { data: null, error: { code: "unavailable" } };
  return service.rpc("telegram_mini_room", {
    p_chat: session.chat, p_player: session.player, p_game: game, p_action: action, p_args: args,
  }).abortSignal(AbortSignal.timeout(5500));
}
