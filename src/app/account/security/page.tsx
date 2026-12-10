import Link from "next/link";
import { authDestination, secondFactorUrl } from "@/lib/auth-destination";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { SecurityForm } from "./security-form";
import "./security.css";

export const metadata = { title: "Безопасность" };
export const dynamic = "force-dynamic";

export default async function SecurityPage({ searchParams }: { searchParams: Promise<{ next?: string; arrival?: string }> }) {
  const { next: destination, arrival } = await searchParams;
  const requested = authDestination(destination ?? "/account/settings");
  const next = requested === "/account/security" ? "/account/settings" : requested;
  const { supabase } = await requirePlayer("/account/security");
  const { data, error } = await supabase.auth.mfa.listFactors();
  const factors = data?.totp.map((factor, index) => ({ id: factor.id, label: factor.friendly_name ?? `Аутентификатор ${index + 1}` })) ?? [];
  return <main className="frame security-frame" id="main">
    <header className="security-top"><Link href={next}>← <span>Двухфакторная защита</span></Link></header>
    <section className="security-shell">
      {error ? <p className="form-note error" role="alert">Не удалось загрузить настройки безопасности. <Link href={secondFactorUrl(next)}>Обновить</Link></p>
        : <SecurityForm next={next} factors={factors} arrival={arrival === "1"} />}
    </section>
  </main>;
}
