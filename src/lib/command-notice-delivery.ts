import "server-only";
import { after } from "next/server";
import { gamePushPublicKey, gamePushSubscription, sendNoticePush } from "@/lib/game-web-push";
import { deliverShum, telegramBotEvent, telegramBotReady, telegramServiceClient } from "@/lib/telegram-server";

type Channel = "push" | "telegram";
type NoticeJob = { id: string; lease: string; expires: number; title: string; body: string; path: string;
  chat?: string; subscription?: unknown };

export function commandNoticeChannels() {
  return { push: Boolean(gamePushPublicKey()), telegram: telegramBotReady() };
}

export function queueCommandNoticeDelivery() {
  const { push, telegram } = commandNoticeChannels();
  if (push || telegram) after(async () => { await deliverCommandNoticeBatch(); });
}

export async function deliverCommandNoticeBatch(): Promise<boolean | null> {
  const { push, telegram } = commandNoticeChannels();
  const channels: Channel[] = [];
  if (push) channels.push("push");
  if (telegram) channels.push("telegram");
  if (!channels.length) return null;
  const results = await Promise.allSettled(channels.map(deliverChannel));
  return results.every(result => result.status === "fulfilled" && result.value);
}

async function deliverChannel(channel: Channel) {
  const client = telegramServiceClient();
  if (!client) return false;
  const { data, error } = await client.rpc("claim_command_notice_jobs", { p_channel: channel, p_size: 16 })
    .abortSignal(AbortSignal.timeout(3500));
  if (error || !Array.isArray(data)) return false;
  const jobs = data as NoticeJob[];
  for (let offset = 0; offset < jobs.length; offset += 4) {
    await Promise.all(jobs.slice(offset, offset + 4).map(async job => {
      const { data: allowed, error } = await client.rpc("can_send_command_notice_job", { p_id: job.id, p_lease: job.lease })
        .abortSignal(AbortSignal.timeout(3500));
      let outcome = error ? "retry" : "cancelled";
      let delay: number | undefined;
      if (allowed && channel === "telegram" && job.chat) {
        const editorial = job.path !== "/account/notifications";
        const delivery = await deliverShum(job.chat, `${job.title}\n\n${job.body}`,
          { title: editorial ? "Открыть афишу" : "Прочитать сообщение", path: job.path });
        outcome = delivery.status === "unavailable" ? "failed" : delivery.status;
        delay = Number.isFinite(delivery.delay) ? delivery.delay : undefined;
        if (delivery.status === "unavailable") await telegramBotEvent({ p_action: "blocked", p_chat: job.chat });
      } else if (allowed && channel === "push") {
        const subscription = gamePushSubscription(job.subscription);
        if (subscription) outcome = await sendNoticePush(subscription, {
          title: job.title, body: Array.from(job.body).slice(0, 140).join(""), path: job.path, key: job.id, expires: job.expires,
        });
      }
      await client.rpc("finish_command_notice_job", { p_id: job.id, p_lease: job.lease, p_status: outcome, p_delay: delay })
        .abortSignal(AbortSignal.timeout(3500));
    }));
  }
  return true;
}
