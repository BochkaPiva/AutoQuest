import Link from "next/link";
import { Palette, UserRound } from "lucide-react";
import { accentStyle, type ProfileLook } from "@/lib/profile-look";
import ui from "./look.module.css";

export function ProfileSettings({ appearance = false, accent, children }: {
  appearance?: boolean; accent?: ProfileLook["accent"]; children: React.ReactNode;
}) {
  return <main className={`player-page ${ui.settings}`} style={accentStyle(accent)} id="main">
    <h1>Настройки профиля</h1>
    <nav className={ui.settingsNav} aria-label="Настройки профиля">
      <Link href="/account/edit" aria-current={!appearance ? "page" : undefined}><UserRound />Данные и фото</Link>
      <Link href="/account/arsenal?tab=backgrounds" aria-current={appearance ? "page" : undefined}><Palette />Оформление</Link>
    </nav>
    {children}
  </main>;
}
