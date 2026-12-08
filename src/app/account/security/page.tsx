import Link from "next/link";
import { authDestination, secondFactorUrl } from "@/lib/auth-destination";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { SecurityEmailForm, SecurityForm } from "./security-form";
import "./security.css";

export const metadata = { title: "Безопасность" };
export const dynamic = "force-dynamic";

export default async function SecurityPage({ searchParams }: { searchParams: Promise<{ next?: string; email?: string }> }) {
  const { next: destination, email } = await searchParams;
  const requested = authDestination(destination ?? "/account/settings");
  const next = requested === "/account/security" ? "/account/settings" : requested;
  const { supabase } = await requirePlayer("/account/security");
  const [{ data, error }, user] = await Promise.all([supabase.auth.mfa.listFactors(), supabase.auth.getUser()]);
  const factors = data?.totp.map((factor, index) => ({ id: factor.id, label: factor.friendly_name ?? `Аутентификатор ${index + 1}` })) ?? [];
  return <main className="frame security-frame" id="main">
    <header className="security-top"><Link href={next}>← <span>Двухфакторная защита</span></Link></header>
    <section className="security-shell">
      {email === "confirmed" && <p className="form-note security-notice" role="status">Почта подтверждена. Теперь можно настроить аутентификатор.</p>}
      {email === "failed" && <p className="form-note error security-notice" role="alert">Ссылка не сработала. Запросите письмо снова и откройте его в том же браузере.</p>}
      {error || user.error ? <p className="form-note error" role="alert">Не удалось загрузить настройки безопасности. <Link href={secondFactorUrl(next)}>Обновить</Link></p>
        : !user.data.user?.email && !factors.length ? <SecurityEmailForm next={next} />
          : <SecurityForm next={next} factors={factors} />}
    </section>
  </main>;
}
