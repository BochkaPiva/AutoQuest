import { Bell, CalendarDays, Flag, KeyRound, LockKeyhole, Mail, Palette, Settings as SettingsIcon, UserRound } from "lucide-react";
import type { CityAdministration } from "@/lib/city-administration";
import type { BuilderWorkspace } from "@/lib/game-builder";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { ThemeControl } from "@/components/theme-control";
import { PlayerRow, PlayerSection } from "@/components/player-ui";
import { SignOutButton } from "./sign-out-button";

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
  return <main id="main" className="player-page">
    <h1>Настройки</h1>
    {password === "changed" && <p className="player-saved" role="status">Пароль сохранён.</p>}
    <div className="player-two-columns">
      <PlayerSection title="Аккаунт" className="player-mode-section">
        <div className="player-stack">
          <PlayerRow href="/account/edit" icon={UserRound} title="Личные данные" detail="Ник, имя, город" />
          <PlayerRow href="/account/notifications" icon={Bell} title="Уведомления" detail="Приглашения и настройки сообщений" />
          <PlayerRow href="/account/shum" icon={Mail} title="Telegram" detail="Связь с ШУМОМ" />
          {process.env.SUPABASE_SECRET_KEY && <PlayerRow href="/account/password" icon={KeyRound}
            title="Пароль для входа по нику" />}
          <div className="player-row"><span className="player-row-icon"><Palette aria-hidden="true" /></span>
            <strong className="player-row-text">Оформление</strong><ThemeControl />
          </div>
        </div>
      </PlayerSection>
      <PlayerSection title="Рабочие режимы" className="player-mode-section">
        <div className="player-stack">
          {Boolean(workspace?.cities.length) &&
            <PlayerRow workspace href="/operations/builder" icon={CalendarDays} title="Конструктор игр" detail="Создание и проведение игр" />}
          {Array.isArray(operators.data) && operators.data.length > 0 &&
            <PlayerRow workspace href="/operations" icon={Flag} title="Диспетчерская" detail="Управление текущими играми" />}
          {(administration?.hasAdminRole || Boolean(administration?.invites.length)) &&
            <PlayerRow workspace href="/operations/admin" icon={SettingsIcon}
              title={administration?.owner ? "Командование" : "Управление городами"} detail="Города и права доступа" />}
          <PlayerRow href="/account/security" icon={LockKeyhole} title="Двухфакторная защита" detail="Защита аккаунта" />
        </div>
      </PlayerSection>
    </div>
    <PlayerSection title="Сессия" className="player-settings-session">
      <SignOutButton />
    </PlayerSection>
  </main>;
}
