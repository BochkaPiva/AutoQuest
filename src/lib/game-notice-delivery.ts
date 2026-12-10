import "server-only";
import { after } from "next/server";
import { deliverGamePushBatch, gamePushPublicKey } from "@/lib/game-web-push";
import { deliverShum, telegramBotEvent, telegramBotReady, telegramServiceClient } from "@/lib/telegram-server";
import { noticeHeading } from "@/lib/notification-copy";

type NoticeJob = { job: string; lease: string; chat: string; game: string; message: string; kind: string };

export function gameNoticeDeliveryReady() {
  return process.env.TELEGRAM_GAME_NOTICES_ENABLED === "true" && telegramBotReady();
}

export function queueGameNoticeDelivery() {
  if (gameNoticeDeliveryReady() || gamePushPublicKey()) after(async () => { await deliverGameNoticeBatch(); });
}

export async function deliverGameNoticeBatch(): Promise<boolean | null> {
  const deliveries = [];
  if (gameNoticeDeliveryReady()) deliveries.push(deliverTelegramBatch());
  if (gamePushPublicKey()) deliveries.push(deliverGamePushBatch());
  const results = await Promise.allSettled(deliveries);
  return results.length ? results.every(result => result.status === "fulfilled" && result.value) : null;
}

async function deliverTelegramBatch() {
  if (!gameNoticeDeliveryReady()) return false;
  const client = telegramServiceClient();
  if (!client) return false;
  const { data, error } = await client.rpc("claim_telegram_notice_jobs", { batch_size: 12 })
    .abortSignal(AbortSignal.timeout(3500));
  if (error || !Array.isArray(data)) return false;
  const jobs = data as NoticeJob[];
  for (let offset = 0; offset < jobs.length; offset += 4) {
    await Promise.all(jobs.slice(offset, offset + 4).map(async job => {
      const { data: allowed, error: authorizationError } = await client.rpc("can_send_telegram_notice",
        { job: job.job, lease: job.lease }).abortSignal(AbortSignal.timeout(3500));
      const heading = noticeHeading(job.kind, job.job);
      const results = job.kind === "results_confirmed";
      const delivery = authorizationError ? { status: "retry" as const } : !allowed ? { status: "cancelled" as const }
        : await deliverShum(job.chat, `${heading}\n\n${job.message}`,
          { title: results ? "Открыть итоги" : job.kind === "riddle_solved" ? "Открыть локацию" : "Игровая комната",
            path: `/games/${job.game}/${results ? "results" : "room"}` });
      if (delivery.status === "unavailable") await telegramBotEvent({ p_action: "blocked", p_chat: job.chat });
      await client.rpc("finish_telegram_notice_job", {
        job: job.job, lease: job.lease, outcome: delivery.status, retry_delay: "delay" in delivery ? delivery.delay ?? null : null,
      }).abortSignal(AbortSignal.timeout(3500));
    }));
  }
  return true;
}
