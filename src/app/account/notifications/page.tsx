import Link from "next/link";
import { cookies } from "next/headers";
import { ArrowLeft } from "lucide-react";
import { NoticeLink } from "@/components/notice-link";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { playerNotifications } from "@/lib/player-notifications";
import type { NoticePreferences } from "@/lib/command-notifications";
import { commandNoticeChannels } from "@/lib/command-notice-delivery";
import { gamePushDeviceCookie, gamePushPublicKey } from "@/lib/game-web-push";
import { isGameId } from "@/lib/game-registration";
import { NoticeSettings } from "./notice-settings";
import "./notice-inbox.css";

export const metadata = { title: "Уведомления" };
export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const [{ supabase, userId }, jar] = await Promise.all([requirePlayer("/account/notifications"), cookies()]);
  const device = jar.get(gamePushDeviceCookie)?.value;
  const [{ invites, notices, error }, preferences] = await Promise.all([playerNotifications(supabase),
    supabase.rpc("player_notice_preferences", { device: isGameId(device) ? device : undefined })]);
  return <main className="player-page notice-page" id="main">
    <Link href="/account/settings" className="player-text-action notice-page-back" aria-label="Назад в настройки">
      <ArrowLeft aria-hidden="true" />Настройки
    </Link>
    <h1>Уведомления</h1>
    {preferences.data && !preferences.error ? <NoticeSettings initial={preferences.data as NoticePreferences} player={userId}
      publicKey={gamePushPublicKey()} telegramAvailable={commandNoticeChannels().telegram} />
      : <section id="notice-settings" className="player-panel notice-settings" aria-labelledby="notice-settings-title">
        <h2 id="notice-settings-title">Настройки уведомлений</h2>
        <p role="alert">Не удалось загрузить настройки уведомлений.</p>
        <Link className="player-button player-button-secondary" href="/account/shum">Настроить ШУМа</Link>
      </section>}
    <section className="notice-inbox" aria-labelledby="notice-inbox-title">
      <h2 id="notice-inbox-title">Сообщения</h2>
      {error ? <section className="player-panel" role="alert">
        <strong>Не удалось загрузить уведомления</strong>
        <p>Проверь связь и обнови страницу.</p>
        <a className="player-button player-button-secondary" href="/account/notifications">Обновить</a>
      </section> : invites.length || notices.length ? <div className="player-stack">
        {invites.map(({ id, teamName }) => <article key={id} className="player-panel player-invite-notice">
          <small>Приглашение</small>
          <h3>{teamName} приглашает тебя</h3>
          <p>Открой раздел «Команда», чтобы ответить на приглашение.</p>
          <Link className="player-button player-button-primary player-button-wide" href="/team#crew-invites">
            Посмотреть приглашение
          </Link>
        </article>)}
        {notices.map(notice => <article key={notice.id} id={`notice-${notice.id}`} className="player-panel notice-inbox-card">
          <div className="notice-inbox-content">
            <small>{notice.read ? "Командование" : "Новое сообщение"}</small>
            <h3>{notice.title}</h3>
            <p>{notice.body}</p>
            <NoticeLink notice={notice.id} className="player-button player-button-secondary" href={notice.path}>
              {notice.scope === "game_review" ? "Открыть согласование" : notice.scope === "game_active" ? "Открыть игровую комнату" : "К играм"}
            </NoticeLink>
          </div>
        </article>)}
      </div> : <section className="player-panel"><strong>Ты на связи</strong><p>Новых уведомлений пока нет.</p></section>}
    </section>
  </main>;
}
