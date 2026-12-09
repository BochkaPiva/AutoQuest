import Link from "next/link";
import { requirePlayer } from "@/lib/supabase/profile-session";

type CrewInvite = { id: string; teamName: string };

export const metadata = { title: "Уведомления" };
export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const { supabase } = await requirePlayer("/account/notifications");
  const { data, error } = await supabase.rpc("team_workspace");
  const invites = (data as { invites?: CrewInvite[] } | null)?.invites ?? [];
  return <main className="player-page" id="main">
    <h1>Уведомления</h1>
    <div className="player-two-columns">
      {error ? <section className="player-panel" role="alert">
        <strong>Не удалось загрузить уведомления</strong>
        <p>Проверь связь и обнови страницу.</p>
        <a className="player-button player-button-secondary" href="/account/notifications">Обновить</a>
      </section> : invites.length ? <div className="player-stack">
        {invites.map(({ id, teamName }) => <article key={id} className="player-panel player-invite-notice">
          <small>Приглашение</small>
          <h2>{teamName} приглашает тебя</h2>
          <p>Открой раздел «Команда», чтобы ответить на приглашение.</p>
          <Link className="player-button player-button-primary player-button-wide" href="/team#crew-invites">
            Посмотреть приглашение
          </Link>
        </article>)}
      </div> : <section className="player-panel"><strong>Ты на связи</strong><p>Новых уведомлений пока нет.</p></section>}
      <aside className="player-panel"><strong>Настройки</strong>
        <p>Управляй подключением уведомлений через ШУМА.</p>
        <Link className="player-button player-button-secondary" href="/account/shum">Управлять уведомлениями</Link>
      </aside>
    </div>
  </main>;
}
