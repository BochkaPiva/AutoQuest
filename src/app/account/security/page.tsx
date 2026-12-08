import Link from "next/link";
import { authDestination } from "@/lib/auth-destination";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { SecurityForm } from "./security-form";
import "./security.css";

export const metadata = { title: "Безопасность" };
export const dynamic = "force-dynamic";

export default async function SecurityPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next: destination } = await searchParams;
  const next = authDestination(destination ?? "/account/settings");
  const { supabase } = await requirePlayer("/account/security");
  const { data, error } = await supabase.auth.mfa.listFactors();
  const factors = data?.totp.map((factor, index) => ({ id: factor.id, label: factor.friendly_name ?? `Аутентификатор ${index + 1}` })) ?? [];
  return <main className="frame security-frame" id="main">
    <header className="security-top"><Link href={next}>← <span>Двухфакторная защита</span></Link></header>
    <section className="security-shell">
      {error ? <p className="form-note error" role="alert">Не удалось загрузить аутентификаторы. <Link href="/account/security">Обновить</Link></p>
        : <SecurityForm next={next === "/account/security" ? "/account/settings" : next} factors={factors} />}
    </section>
  </main>;
}
