import Link from "next/link";
import { ArrowUpRight, Flag, KeyRound, LogOut, Map, ShieldCheck } from "lucide-react";
import type { CityAdministration } from "@/lib/city-administration";
import type { BuilderWorkspace } from "@/lib/game-builder";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { ThemeControl } from "@/components/theme-control";
import { ProfileTop } from "../profile-view";
import { signOut } from "../actions";

export const metadata = { title: "Настройки аккаунта" };
export const dynamic = "force-dynamic";

export default async function Settings({ searchParams }: { searchParams: Promise<{ password?: string }> }) {
  const { supabase } = await requirePlayer("/account/settings");
  const [operators, builder, admin] = await Promise.all([
    supabase.rpc("operator_games"), supabase.rpc("game_builder_workspace"), supabase.rpc("city_admin_workspace"),
  ]);
  const workspace = builder.data as BuilderWorkspace | null;
  const administration = admin.data as CityAdministration | null;
  const { password } = await searchParams;
  return <main id="main" className="dossier">
    <ProfileTop back="/account" title="Настройки" />
    <div className="dossier-body dossier-settings">
      {password === "changed" && <p className="form-note" role="status">Пароль сохранён.</p>}
      <div className="dossier-tile"><strong>Оформление</strong><ThemeControl /></div>
      <Link href="/account#telegram" className="dossier-tile"><strong>ШУМ в Telegram</strong><ArrowUpRight aria-hidden="true" /></Link>
      <Link href="/account/security" className="dossier-tile"><strong>Безопасность</strong><ShieldCheck aria-hidden="true" /></Link>
      {process.env.SUPABASE_SECRET_KEY && <Link href="/account/password" className="dossier-tile">
        <strong>Пароль для входа по нику</strong><KeyRound aria-hidden="true" /></Link>}
      {(administration?.hasAdminRole || Boolean(administration?.invites.length)) &&
        <Link href="/operations/admin" className="dossier-tile"><strong>Управление городами</strong><ArrowUpRight aria-hidden="true" /></Link>}
      {Array.isArray(operators.data) && operators.data.length > 0 &&
        <Link href="/operations" className="dossier-tile"><strong>Пульт организатора</strong><Flag aria-hidden="true" /></Link>}
      {Boolean(workspace?.cities.length) &&
        <Link href="/operations/builder" className="dossier-tile"><strong>Конструктор игр</strong><Map aria-hidden="true" /></Link>}
      <form action={signOut}><button className="button secondary"><LogOut aria-hidden="true" />Выйти из аккаунта</button></form>
    </div>
  </main>;
}
