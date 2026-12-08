import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { after } from "next/server";
import { cookies } from "next/headers";
import { authCookieOptions } from "@/lib/config";
import { telegramOnboardingCookie } from "@/lib/telegram-connection";
import { adminSupabase } from "@/lib/supabase/admin";
import { jsonObject } from "@/lib/supabase/json";
import { destinationAfterSignIn } from "@/lib/supabase/profile-session";
import type { serverSupabase } from "@/lib/supabase/server";
import { tryTelegramWelcome } from "@/lib/telegram-server";
import { tryTelegramCityWelcome } from "@/lib/telegram-city";

type Client = NonNullable<Awaited<ReturnType<typeof serverSupabase>>>;
export const telegramCallback = "/auth/telegram";
export const telegramLoginCookie = "madzone-telegram-login";

function hash(value: string) {
  return createHash("sha256").update(value);
}

export function telegramOidcConfig() {
  const clientId = process.env.TELEGRAM_LOGIN_CLIENT_ID;
  const clientSecret = process.env.TELEGRAM_LOGIN_CLIENT_SECRET;
  return process.env.TELEGRAM_LOGIN_ENABLED === "true" && clientId && /^\d+$/.test(clientId) && clientSecret
    ? { clientId, clientSecret } : null;
}

export function createTelegramLogin(clientId: string, origin: string, next: string) {
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const nonce = randomBytes(32).toString("base64url");
  const url = new URL("https://oauth.telegram.org/auth");
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: new URL(telegramCallback, origin).href,
    response_type: "code",
    scope: process.env.TELEGRAM_LOGIN_BOT_ACCESS === "true" ? "openid profile telegram:bot_access" : "openid profile",
    state, nonce: hash(nonce).digest("hex"),
    code_challenge_method: "S256", code_challenge: hash(verifier).digest("base64url"),
  }).toString();
  return { url, cookie: JSON.stringify({ state, verifier, nonce, next }) };
}

export function readTelegramLogin(value: string | undefined) {
  if (!value) return null;
  try {
    const data = JSON.parse(value) as { state?: unknown; verifier?: unknown; nonce?: unknown; next?: unknown };
    const valid = (field: unknown): field is string => typeof field === "string" && /^[A-Za-z0-9_-]{43}$/.test(field);
    if (!data || !valid(data.state) || !valid(data.verifier) || !valid(data.nonce)) return null;
    return { state: data.state, verifier: data.verifier, nonce: data.nonce, next: data.next };
  } catch {
    return null;
  }
}

export async function exchangeTelegramCode(config: { clientId: string; clientSecret: string }, origin: string, code: string, verifier: string) {
  const authorization = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64");
  try {
    const reply = await fetch("https://oauth.telegram.org/token", {
      method: "POST",
      cache: "no-store",
      headers: { Authorization: `Basic ${authorization}`, "Content-Type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(8000),
      body: new URLSearchParams({
        grant_type: "authorization_code", code, code_verifier: verifier, client_id: config.clientId,
        redirect_uri: new URL(telegramCallback, origin).href,
      }),
    });
    if (!reply.ok) return null;
    const data = await reply.json() as { id_token?: unknown; access_token?: unknown };
    return typeof data.id_token === "string" && typeof data.access_token === "string"
      ? { token: data.id_token, access_token: data.access_token } : null;
  } catch {
    return null;
  }
}

export async function rememberVerifiedTelegramIdentity(token: string, playerId: string, clientId: string): Promise<boolean> {
  // Supabase has verified this exact token and opened the corresponding session before this runs.
  const [, payload] = token.split(".");
  if (!payload) return true;
  let claims: { id?: unknown; sub?: unknown; aud?: unknown; iss?: unknown };
  try { claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")); }
  catch { return true; }
  if (!claims || claims.iss !== "https://oauth.telegram.org" || typeof claims.sub !== "string") return true;
  if (claims.aud !== clientId && !(Array.isArray(claims.aud) && claims.aud.includes(clientId))) return true;
  const id = typeof claims.id === "number" || typeof claims.id === "string" && /^[1-9][0-9]{0,15}$/.test(claims.id)
    ? Number(claims.id) : 0;
  if (!Number.isSafeInteger(id) || id < 1 || id > 4503599627370495) return true;
  const admin = adminSupabase();
  if (!admin) return true;
  const { data, error } = await admin.rpc("remember_telegram_identity", { p_chat: id, p_player: playerId, p_subject: claims.sub })
    .abortSignal(AbortSignal.timeout(3500));
  return error ? true : data === true;
}

export async function finishTelegramLogin(supabase: Client, playerId: string, destination: string) {
  const status = await supabase.rpc("player_telegram");
  if (jsonObject(status.data)?.loginConflict === true) {
    await supabase.auth.signOut({ scope: "local" });
    return null;
  }
  const next = await destinationAfterSignIn(supabase, destination);
  if (next.startsWith("/account/setup?")) {
    const jar = await cookies();
    jar.set(telegramOnboardingCookie, playerId, { ...authCookieOptions, path: "/account", maxAge: 1800 });
    await tryTelegramWelcome(playerId);
  } else {
    after(async () => {
      await tryTelegramWelcome(playerId);
      await tryTelegramCityWelcome(playerId);
    });
  }
  return next;
}
