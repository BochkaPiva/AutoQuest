import "server-only";
import { deliverShum, telegramBotReady, telegramServiceClient } from "@/lib/telegram-server";

type NoticeJob = { job: string; lease: string; chat: string; game: string; message: string; kind: "message" | "hint" };

export function gameNoticeDeliveryReady() {
  return process.env.TELEGRAM_GAME_NOTICES_ENABLED === "true" && telegramBotReady();
}

export async function deliverGameNoticeBatch() {
  if (!gameNoticeDeliveryReady()) return false;
  const client = telegramServiceClient();
  if (!client) return false;
  const { data, error } = await client.rpc("claim_telegram_notice_jobs", { batch_size: 12 })
    .abortSignal(AbortSignal.timeout(3500));
  if (error || !Array.isArray(data)) return false;
  const jobs = data as NoticeJob[];
  for (let offset = 0; offset < jobs.length; offset += 4) {
    await Promise.all(jobs.slice(offset, offset + 4).map(async job => {
      const heading = job.kind === "hint" ? "Подсказка организатора" : "Сообщение организатора";
      const delivery = await deliverShum(job.chat, `${heading}\n\n${job.message}`,
        { title: "Игровая комната", path: `/games/${job.game}/room` });
      await client.rpc("finish_telegram_notice_job", {
        job: job.job, lease: job.lease, outcome: delivery.status, retry_delay: delivery.delay ?? null,
      }).abortSignal(AbortSignal.timeout(3500));
    }));
  }
  return true;
}
