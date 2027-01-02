import { SuccessToast } from "@/components/success-toast";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { ArrowRight, KeyRound, Mail } from "lucide-react";
import { EntryBack } from "@/components/entry-shell";
import { EntryLayout } from "@/components/entry-layout";
import { EntryDocuments } from "@/components/entry-documents";
import { recoveryHosts, siteOrigin, supabaseConfig } from "@/lib/config";
import { authDestination, emailSignInUrl, signInUrl } from "@/lib/auth-destination";
import { serverSupabase } from "@/lib/supabase/server";
import { readEmailAttempt } from "@/lib/supabase/email-attempt";
import { destinationAfterSignIn } from "@/lib/supabase/profile-session";
import { telegramLogin } from "./actions";
import { EmailForm, TelegramSubmit } from "./login-form";
import { PasswordForm } from "./password-form";

export const metadata = { title: "Вход" };

export default async function SignIn({ searchParams }: {
  searchParams: Promise<{ status?: string; next?: string; method?: string }>;
}) {
  const { status, next, method } = await searchParams;
  const destination = authDestination(next);
  const authReady = Boolean(supabaseConfig());
  const emailEnabled = authReady && process.env.LEGACY_EMAIL_SIGN_IN_ENABLED === "true";
  const passwordEnabled = authReady && Boolean(process.env.SUPABASE_SECRET_KEY);
  const host = (await headers()).get("host")?.toLowerCase();
  const onRecoveryHost = recoveryHosts.some((recoveryHost) => recoveryHost === host);
  const telegramConfigured = authReady && Boolean(siteOrigin()) && process.env.TELEGRAM_LOGIN_ENABLED === "true";
  const telegramEnabled = telegramConfigured && !onRecoveryHost;
  const showEmail = method === "email" && emailEnabled;
  const passwordMethod = passwordEnabled && (method === "login" || method === "signup" || method === "recover") ? method : null;
  const hasForm = Boolean(showEmail || passwordMethod);
  if (authReady) {
    const supabase = await serverSupabase();
    const session = await supabase?.auth.getClaims();
    if (supabase && session?.data?.claims.sub && session.data.claims.is_anonymous !== true) {
      redirect(await destinationAfterSignIn(supabase, destination));
    }
  }
  const attempt = showEmail ? await readEmailAttempt() : null;
  const landing = destination === "/games" ? "/" : `/?${new URLSearchParams({ next: destination })}`;
  return (
    <EntryLayout screen={hasForm ? "email" : "method"}>
        {!hasForm && <Image className="entry-streak" src="/images/welcome-entry-streak.webp" alt="" width={164} height={111} loading="eager" />}
        <div className="entry-top">
          <EntryBack href={hasForm ? signInUrl(destination) : landing} label={hasForm ? "К выбору входа" : "На главную"} />
        </div>
        {showEmail ? <EmailForm next={destination} initial={attempt
          ? { step: "otp", email: attempt.email, resendAt: attempt.resendAt } : { step: "email", email: "" }} />
          : passwordMethod ? <PasswordForm key={passwordMethod} next={destination} method={passwordMethod} />
          : <div className="entry-method-content">
            <Image src="/brand/monogram.webp" alt="" width={111} height={57} priority />
            <h1>Вход в MADZONE</h1>
            {host === "madzonegame.ru" && <a className="entry-lead" rel="noreferrer"
              href={`https://${recoveryHosts[0]}/sign-in?method=login`}>Резервный вход по нику ↗</a>}
            {onRecoveryHost && telegramConfigured && <p className="entry-lead">Вход через Telegram доступен на основном домене.</p>}
            <div className="entry-method-options">
              {telegramEnabled && <form action={telegramLogin}>
                <input type="hidden" name="next" value={destination} /><TelegramSubmit />
              </form>}
              {passwordEnabled && <Link className="entry-action entry-secondary" href={`${signInUrl(destination)}&method=login`}>
                <KeyRound aria-hidden="true" /><span>Войти по нику</span><ArrowRight aria-hidden="true" />
              </Link>}
              {emailEnabled && <Link className="entry-action entry-secondary" href={emailSignInUrl(destination)}>
                <Mail aria-hidden="true" /><span>{telegramEnabled ? "Войти по почте" : "По e-mail"}</span><ArrowRight aria-hidden="true" />
              </Link>}
              {!telegramEnabled && !passwordEnabled && !emailEnabled && <p className="entry-error" role="status">Вход пока недоступен.</p>}
              {status === "account_deleted" && <SuccessToast message="Аккаунт удалён." consume="status" />}
              {status && status !== "account_deleted" && <p className="entry-error" role="alert">
                {status === "cancelled" ? "Вход через Telegram отменён."
                  : status === "telegram_mismatch" ? "Выбери Telegram, подключённый к профилю, или войди по нику."
                  : "Не удалось войти через Telegram. Попробуй ещё раз."}
              </p>}
            </div>
          </div>}
        <EntryDocuments from={showEmail ? "email" : passwordMethod ?? "sign-in"} />
    </EntryLayout>
  );
}
