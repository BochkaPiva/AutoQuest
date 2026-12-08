import Link from "next/link";
import { ArrowUpRight, Flag, LogOut, Map } from "lucide-react";
import type { BuilderWorkspace } from "@/lib/game-builder";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { ThemeControl } from "@/components/theme-control";
import { ProfileTop } from "../profile-view";
import { signOut } from "../actions";

export const metadata = { title: "Настройки аккаунта" };
export const dynamic = "force-dynamic";

export default async function Settings() {
  const { supabase } = await requirePlayer("/account/settings");
  const [operators, builder] = await Promise.all([supabase.rpc("operator_games"), supabase.rpc("game_builder_workspace")]);
  const workspace = builder.data as BuilderWorkspace | null;
  return <main id="main" className="dossier">
    <ProfileTop back="/account" title="Настройки" />
    <div className="dossier-body dossier-settings">
      <div className="dossier-tile"><strong>Оформление</strong><ThemeControl /></div>
      <Link href="/account#telegram" className="dossier-tile"><strong>ШУМ в Telegram</strong><ArrowUpRight aria-hidden="true" /></Link>
      {Array.isArray(operators.data) && operators.data.length > 0 &&
        <Link href="/operations" className="dossier-tile"><strong>Пульт организатора</strong><Flag aria-hidden="true" /></Link>}
      {Boolean(workspace?.cities.length) &&
        <Link href="/operations/builder" className="dossier-tile"><strong>Конструктор игр</strong><Map aria-hidden="true" /></Link>}
      <form action={signOut}><button className="button secondary"><LogOut aria-hidden="true" />Выйти из аккаунта</button></form>
    </div>
  </main>;
}
