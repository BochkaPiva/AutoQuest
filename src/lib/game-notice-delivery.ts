import "server-only";
import { after } from "next/server";
import { deliverGamePushBatch, gamePushPublicKey } from "@/lib/game-web-push";
import { deliverShum, telegramBotEvent, telegramBotReady, telegramServiceClient } from "@/lib/telegram-server";

const headings = {
  hint: "Подсказка организатора", message: "Сообщение организатора", start: "Игра началась", pause: "Игра на паузе",
  resume: "Игра продолжилась", finish: "Игра завершена", riddle_solved: "Локация открыта", stage_opened: "Открыт новый этап",
  team_finished: "Экипаж на финише", results_confirmed: "Итоги утверждены",
  incident_skip: "Маршрут обновлён", incident_reinstate: "Экипаж возвращён в игру",
} as const;
type NoticeJob = { job: string; lease: string; chat: string; game: string; message: string; kind: keyof typeof headings };

export function gameNoticeDeliveryReady() {
  return process.env.TELEGRAM_GAME_NOTICES_ENABLED === "true" && telegramBotReady();
}

export function queueGameNoticeDelivery() {
  if (gameNoticeDeliveryReady() || gamePushPublicKey()) after(async () => { await deliverGameNoticeBatch(); });
}

export async function deliverGameNoticeBatch() {
  const deliveries = [];
  if (gameNoticeDeliveryReady()) deliveries.push(deliverTelegramBatch());
  if (gamePushPublicKey()) deliveries.push(deliverGamePushBatch(headings));
  const results = await Promise.allSettled(deliveries);
  return results.length > 0 && results.every(result => result.status === "fulfilled" && result.value);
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
      const heading = headings[job.kind] ?? "Событие игры";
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
