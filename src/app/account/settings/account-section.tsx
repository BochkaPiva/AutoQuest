import { Bell, LockKeyhole, UserRound } from "lucide-react";
import { PlayerRow, PlayerSection } from "@/components/player-ui";

const items = [
  { href: "/account/edit", icon: UserRound, title: "Личные данные", detail: "Фото, ник, город и оформление" },
  { href: "/account/notifications", icon: Bell, title: "Уведомления", detail: "Push и ШУМ в Telegram" },
  { href: "/account/security", icon: LockKeyhole, title: "Безопасность", detail: "Пароль, вход и удаление аккаунта" },
];

export function AccountSection({ loading = false }: { loading?: boolean }) {
  return <PlayerSection title="Аккаунт" className="player-mode-section">
    <div className="player-stack">
      {items.map(item => <PlayerRow key={item.href} {...item} href={loading ? undefined : item.href} />)}
    </div>
  </PlayerSection>;
}
