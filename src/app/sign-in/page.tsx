import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Icon } from "@/components/icons";
import { siteOrigin, supabaseConfig } from "@/lib/config";
import { serverSupabase } from "@/lib/supabase/server";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Вход" };

export default async function SignIn({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams;
  const emailEnabled = Boolean(supabaseConfig());
  const telegramEnabled = emailEnabled && Boolean(siteOrigin()) && process.env.TELEGRAM_LOGIN_ENABLED === "true";
  if (emailEnabled) {
    const supabase = await serverSupabase();
    const session = await supabase?.auth.getClaims();
    if (session?.data?.claims.sub) redirect("/account");
  }

  return (
    <main className="frame inner" id="main">
      <div className="auth-home"><Link className="back-link" href="/"><Icon name="back" /> На главную</Link></div>
      <section className="auth-shell" aria-labelledby="sign-in-title">
        <div className="auth-card">
          <h1 id="sign-in-title">Вход в игру</h1>
          {status && <p className="form-note error" role="alert">Не удалось войти. Попробуйте ещё раз.</p>}
          <LoginForm emailEnabled={emailEnabled} telegramEnabled={telegramEnabled} />
          {!emailEnabled && <div className="auth-form auth-notice">
            <p className="form-note">Вход пока недоступен.</p>
            <Link href="/demo" className="text-button">Попробовать демо</Link>
          </div>}
        </div>
        <div className="auth-visual" aria-hidden="true" />
      </section>
    </main>
  );
}
