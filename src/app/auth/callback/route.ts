import { NextResponse, type NextRequest } from "next/server";
import { serverSupabase } from "@/lib/supabase/server";
import { jsonObject } from "@/lib/supabase/json";
import { siteOrigin } from "@/lib/config";
import { authArrivalUrl, authDestination, authDestinationCookie, secondFactorUrl, securityEmailIntentCookie } from "@/lib/auth-destination";
import { destinationAfterSignIn } from "@/lib/supabase/profile-session";
import { telegramLinkIntentCookie } from "@/lib/telegram-connection";
import { finishTelegramLogin } from "@/lib/telegram-login";

export async function GET(request: NextRequest) {
  const origin = siteOrigin();
  if (!origin) return new Response("Auth unavailable", { status: 503 });

  const cancelled = request.nextUrl.searchParams.get("error") === "access_denied";
  const linkingPlayer = request.cookies.get(telegramLinkIntentCookie)?.value;
  const verifyingEmail = request.cookies.get(securityEmailIntentCookie)?.value;
  const failure = new URL(cancelled ? "/sign-in?status=cancelled" : "/sign-in?status=callback", origin);
  const destination = authDestination(request.cookies.get(authDestinationCookie)?.value);
  if (destination !== "/games") failure.searchParams.set("next", destination);
  const code = request.nextUrl.searchParams.get("code");
  const supabase = await serverSupabase();
  const finish = (target: URL) => {
    const response = NextResponse.redirect(target);
    for (const cookie of [authDestinationCookie, securityEmailIntentCookie, telegramLinkIntentCookie]) {
      response.cookies.set(cookie, "", { path: "/auth/callback", maxAge: 0 });
    }
    return response;
  };
  if (verifyingEmail) {
    const target = new URL(secondFactorUrl(destination), origin);
    if (!code || !supabase) {
      target.searchParams.set("email", "failed");
      return finish(target);
    }
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (data.user && data.user.id !== verifyingEmail) await supabase.auth.signOut({ scope: "local" });
    target.searchParams.set("email", !error && data.user?.id === verifyingEmail && data.user.email_confirmed_at
      ? "confirmed" : "failed");
    return finish(target);
  }
  const account = (result: string) => new URL(`/account?telegram=${result}#telegram`, origin);
  if (!code || !supabase) return finish(linkingPlayer ? account(cancelled ? "login_cancelled" : "login_failed") : failure);

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return finish(linkingPlayer ? account("login_failed") : failure);
  if (linkingPlayer) {
    if (data.user?.id !== linkingPlayer) return finish(account("login_failed"));
    const status = await supabase.rpc("player_telegram");
    if (!status.error && jsonObject(status.data)?.loginMatches === true) return finish(account("login_linked"));
    const identities = await supabase.auth.getUserIdentities();
    const telegram = identities.data?.identities.find((identity) => identity.provider === "custom:telegram");
    if (telegram) {
      const { error: unlinkError } = await supabase.auth.unlinkIdentity(telegram);
      if (unlinkError) return finish(account("login_review"));
    }
    return finish(account("login_wrong"));
  }
  if (data.user?.id) {
    const target = await finishTelegramLogin(supabase, data.user.id, destination);
    if (!target) {
      failure.searchParams.set("status", "telegram_mismatch");
      return finish(failure);
    }
    return finish(new URL(authArrivalUrl(target), origin));
  }
  return finish(new URL(authArrivalUrl(await destinationAfterSignIn(supabase, destination)), origin));
}
