import Link from "next/link";
import { notFound } from "next/navigation";
import { commandNoticeChannels } from "@/lib/command-notice-delivery";
import { commandNotificationsPath, noticeAudiences, type CommandNoticeWorkspace } from "@/lib/command-notifications";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { AdminFactor } from "../admin-factor";
import { ControlShell, PageHeading } from "../control-shell";
import { NoticeComposer } from "./notice-composer";
import "./notice-composer.css";

export const metadata = { title: "Уведомления Командования" };

const journalDate = new Intl.DateTimeFormat("ru", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Moscow" });

export default async function CommandNotificationsPage() {
  const { supabase, profile } = await requirePlayer(commandNotificationsPath);
  const workspace = await supabase.rpc("command_notice_workspace");
  if (workspace.error?.code === "42501") {
    const access = await supabase.rpc("city_admin_workspace");
    if (!(access.data as { hasAdminRole?: boolean } | null)?.hasAdminRole) notFound();
  }
  const data = workspace.data as CommandNoticeWorkspace | null;
  return <ControlShell section="menu" nickname={profile?.nickname ?? null} requests={0} reviews={0}
    detail={{ title: "Уведомления", back: "/operations/admin?section=menu" }}>
    <div className="notice-command">
      <PageHeading title="Уведомления" subtitle="Объявления по городам и сообщения участникам игры" />
      {workspace.error || !data ? <p className="form-note error" role="alert">
        {workspace.error?.code === "42501" ? <AdminFactor destination={commandNotificationsPath} />
          : <Link href={commandNotificationsPath}>Не удалось загрузить. Повторить</Link>}
      </p> : <>
        <NoticeComposer workspace={data} channels={commandNoticeChannels()} />
        <section className="notice-history" aria-labelledby="notice-history-title">
          <div className="notice-history-head"><h2 id="notice-history-title">История отправок</h2><small>Время МСК</small></div>
          {data.history.length ? <ul>
            {data.history.map(item => <li key={item.id}>
              <div><strong>{item.title}</strong><small>{item.city ?? noticeAudiences[item.scope].label}{item.game ? ` · ${item.game}` : ""}</small></div>
              <div><strong>{item.counts.inbox} в приложении</strong>
                <small>{item.counts.push + item.counts.telegram === 0 ? "Только в приложении"
                  : `Push-устройств ${item.counts.push} · Получателей Telegram ${item.counts.telegram}`}</small>
                <small>Доставлено: {item.delivery.sent ?? 0}
                  {Boolean((item.delivery.pending ?? 0) + (item.delivery.sending ?? 0)) &&
                    ` · В очереди: ${(item.delivery.pending ?? 0) + (item.delivery.sending ?? 0)}`}
                  {Boolean((item.delivery.failed ?? 0) + (item.delivery.uncertain ?? 0)) &&
                    ` · Требуют проверки: ${(item.delivery.failed ?? 0) + (item.delivery.uncertain ?? 0)}`}
                </small>
              </div>
              <time dateTime={item.sentAt}>{journalDate.format(new Date(item.sentAt))}</time>
            </li>)}
          </ul> : <p className="control-muted">Отправленных сообщений пока нет.</p>}
        </section>
      </>}
    </div>
  </ControlShell>;
}
