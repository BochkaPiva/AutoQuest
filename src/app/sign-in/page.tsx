import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Mail } from "lucide-react";
import { EntryBack } from "@/components/entry-shell";
import { EntryDocuments } from "@/components/entry-documents";
import { siteOrigin, supabaseConfig } from "@/lib/config";
import { authDestination, emailSignInUrl, signInUrl } from "@/lib/auth-destination";
import { serverSupabase } from "@/lib/supabase/server";
import { readEmailAttempt } from "@/lib/supabase/email-attempt";
import { destinationAfterSignIn } from "@/lib/supabase/profile-session";
import { telegramLogin } from "./actions";
import { EmailForm, TelegramSubmit } from "./login-form";

export const metadata = { title: "Вход" };

export default async function SignIn({ searchParams }: {
  searchParams: Promise<{ status?: string; next?: string; method?: string }>;
}) {
  const { status, next, method } = await searchParams;
  const destination = authDestination(next);
  const emailEnabled = Boolean(supabaseConfig());
  const telegramEnabled = emailEnabled && Boolean(siteOrigin()) && process.env.TELEGRAM_LOGIN_ENABLED === "true";
  const showEmail = method === "email" && emailEnabled;
  if (emailEnabled) {
    const supabase = await serverSupabase();
    const session = await supabase?.auth.getClaims();
    if (supabase && session?.data?.claims.sub && session.data.claims.is_anonymous !== true) {
      redirect(await destinationAfterSignIn(supabase, destination));
    }
  }
  const attempt = showEmail ? await readEmailAttempt() : null;
  const landing = destination === "/games" ? "/" : `/?${new URLSearchParams({ next: destination })}`;
  return (
    <main className="entry-surface" id="main">
      <div className={`entry-column ${showEmail ? "entry-email" : "entry-method"}`}>
        {!showEmail && <Image className="entry-streak" src="/images/welcome-entry-streak.webp" alt="" width={164} height={111} />}
        <div className="entry-top">
          <EntryBack href={showEmail ? signInUrl(destination) : landing} label={showEmail ? "К выбору входа" : "На приветствие"} />
        </div>
        {showEmail ? <EmailForm next={destination} initial={attempt
          ? { step: "otp", email: attempt.email, resendAt: attempt.resendAt } : { step: "email", email: "" }} />
          : <div className="entry-method-content">
            <Image src="/brand/monogram.webp" alt="" width={111} height={57} priority />
            <h1>Вход в MADZONE</h1>
            <p className="entry-lead">Продолжи через удобный способ</p>
            <div className="entry-method-options">
              {telegramEnabled && <form action={telegramLogin}>
                <input type="hidden" name="next" value={destination} /><TelegramSubmit />
              </form>}
              {emailEnabled ? <Link className="entry-action entry-secondary" href={emailSignInUrl(destination)}>
                <Mail aria-hidden="true" /><span>По e-mail</span><ArrowRight aria-hidden="true" />
              </Link> : <p className="entry-error" role="status">Вход пока недоступен.</p>}
              {status && <p className="entry-error" role="alert">
                {status === "cancelled" ? "Вход через Telegram отменён."
                  : status === "telegram_mismatch" ? "Этот Telegram отличается от подключённого в профиле. Войди по почте."
                  : "Не удалось войти через Telegram. Повтори попытку или выбери почту."}
              </p>}
            </div>
          </div>}
        <EntryDocuments />
      </div>
    </main>
  );
}
