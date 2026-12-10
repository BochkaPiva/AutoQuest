import { NextResponse, type NextRequest } from "next/server";
import { authArrivalUrl, authDestination, signInUrl } from "@/lib/auth-destination";
import { authCookieOptions, siteOrigin } from "@/lib/config";
import { serverSupabase } from "@/lib/supabase/server";
import {
  exchangeTelegramCode, finishTelegramLogin, readTelegramLogin, rememberVerifiedTelegramIdentity,
  telegramCallback, telegramLoginCookie, telegramOidcConfig,
} from "@/lib/telegram-login";

export async function GET(request: NextRequest) {
  const origin = siteOrigin();
  const config = telegramOidcConfig();
  if (!origin || !config) return new Response("Auth unavailable", { status: 503 });
  const flow = readTelegramLogin(request.cookies.get(telegramLoginCookie)?.value);
  const destination = authDestination(flow?.next);
  const finish = (target: URL) => {
    const response = NextResponse.redirect(target);
    response.headers.set("Cache-Control", "private, no-store");
    response.cookies.set(telegramLoginCookie, "", { ...authCookieOptions, path: telegramCallback, maxAge: 0 });
    return response;
  };
  const fail = (status: string) => {
    const url = new URL(signInUrl(destination), origin);
    url.searchParams.set("status", status);
    return finish(url);
  };

  const params = request.nextUrl.searchParams;
  if (request.nextUrl.host !== new URL(origin).host || !flow || params.get("state") !== flow.state) return fail("callback");
  const code = params.get("code");
  if (!code || code.length > 1024) return fail(params.get("error") === "access_denied" ? "cancelled" : "callback");
  const tokens = await exchangeTelegramCode(config, origin, code, flow.verifier);
  if (!tokens) return fail("callback");
  const supabase = await serverSupabase();
  if (!supabase) return fail("callback");
  const { data, error } = await supabase.auth.signInWithIdToken({ provider: "custom:telegram", nonce: flow.nonce, ...tokens });
  if (error || !data.user) return fail("callback");
  if (!await rememberVerifiedTelegramIdentity(tokens.token, data.user.id, config.clientId)) {
    await supabase.auth.signOut({ scope: "local" });
    return fail("telegram_mismatch");
  }
  const next = await finishTelegramLogin(supabase, data.user.id, destination);
  return next ? finish(new URL(authArrivalUrl(next), origin)) : fail("telegram_mismatch");
}
