import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Icon } from "@/components/icons";
import { serverSupabase } from "@/lib/supabase/server";
import { saveNickname, signOut } from "./actions";

export const metadata: Metadata = { title: "Профиль" };
export const dynamic = "force-dynamic";

const messages: Record<string, string> = {
  saved: "Никнейм сохранён.",
  invalid: "Введите от 3 до 24 букв, цифр, пробелов, дефисов или подчёркиваний.",
  taken: "Этот никнейм уже занят.",
  unavailable: "Не удалось сохранить никнейм. Попробуйте позже.",
};

export default async function Account({ searchParams }: { searchParams: Promise<{ profile?: string }> }) {
  const supabase = await serverSupabase();
  if (!supabase) redirect("/sign-in");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");

  const [{ data, error }, { profile }] = await Promise.all([
    supabase.from("profiles").select("nickname").eq("id", user.id).maybeSingle(),
    searchParams,
  ]);
  const status = profile && Object.hasOwn(messages, profile) ? messages[profile] : null;

  return (
    <main id="main" className="frame inner">
      <Link href="/" className="back-link"><Icon name="back" /> На главную</Link>
      <section className="work-card" aria-labelledby="account-title">
        <h1 id="account-title">Профиль</h1>
        {user.email && <p className="form-note account-content">{user.email}</p>}
        {error ? <p className="form-note error account-content">Профиль пока недоступен.</p> : (
          <form action={saveNickname} className="auth-form account-content">
            <label htmlFor="nickname" className="form-label">Игровой никнейм</label>
            <input id="nickname" name="nickname" className="field" minLength={3} maxLength={24}
              autoComplete="nickname" defaultValue={data?.nickname ?? ""} required />
            {status && <p role="status" className={profile === "saved" ? "form-note success" : "form-note error"}>{status}</p>}
            <button type="submit" className="button primary">Сохранить</button>
          </form>
        )}
        <form action={signOut}><button type="submit" className="text-button">Выйти</button></form>
      </section>
    </main>
  );
}
