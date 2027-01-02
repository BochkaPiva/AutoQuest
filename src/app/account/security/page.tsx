import { SuccessToast } from "@/components/success-toast";
import Link from "next/link";
import { BackLink } from "@/components/back-link";
import { KeyRound, ShieldCheck, Trash2 } from "lucide-react";
import { authDestination, secondFactorUrl } from "@/lib/auth-destination";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { PlayerRow, PlayerSection } from "@/components/player-ui";
import { SecurityForm } from "./security-form";
import "./security.css";

export const metadata = { title: "Безопасность" };
export const dynamic = "force-dynamic";

export default async function SecurityPage({ searchParams }: { searchParams: Promise<{ next?: string; arrival?: string; password?: string }> }) {
  const { next: destination, arrival, password } = await searchParams;
  const next = authDestination(destination ?? "/account/security");
  const { supabase } = await requirePlayer("/account/security");
  const { data, error } = await supabase.auth.mfa.listFactors();
  const factors = data?.totp.map((factor, index) => ({ id: factor.id, label: factor.friendly_name ?? `Аутентификатор ${index + 1}` })) ?? [];
  if (!destination) return <main className="player-page account-menu" id="main">
    <h1>Безопасность</h1>
    {password === "changed" && <SuccessToast consume="password" message="Пароль сохранён." />}
    <div className="player-two-columns">
      <PlayerSection title="Вход">
        <div className="player-stack">
          {process.env.SUPABASE_SECRET_KEY && <PlayerRow href="/account/password" icon={KeyRound}
            title="Пароль" detail="Для входа по нику" />}
          <PlayerRow href={secondFactorUrl("/account/security")} icon={ShieldCheck} title="Двухфакторная защита"
            detail={error ? "Открыть настройки" : factors.length ? "Аутентификатор подключён" : "Подключить аутентификатор"} />
        </div>
      </PlayerSection>
      <PlayerSection title="Управление аккаунтом" className="player-mode-section account-danger">
        <PlayerRow href="/account/delete" icon={Trash2} title="Удалить аккаунт" />
      </PlayerSection>
    </div>
  </main>;
  return <main className="player-page account-detail security-frame" id="main">
    <header className="security-top"><BackLink href={next === "/account/password" ? "/account/security" : next} /></header>
    <section className="security-shell">
      {error ? <p className="form-note error" role="alert">Не удалось загрузить настройки безопасности. <Link href={secondFactorUrl(next)}>Обновить</Link></p>
        : <SecurityForm next={next} factors={factors} arrival={arrival === "1"} />}
    </section>
  </main>;
}
