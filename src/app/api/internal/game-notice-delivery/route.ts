import { timingSafeEqual } from "node:crypto";
import { commandNoticeChannels, deliverCommandNoticeBatch } from "@/lib/command-notice-delivery";
import { deliverGameNoticeBatch, gameNoticeDeliveryReady } from "@/lib/game-notice-delivery";

export async function POST(request: Request) {
  const authorization = Buffer.from(request.headers.get("authorization") ?? "");
  const valid = [process.env.CRON_SECRET, process.env.NOTIFICATION_CRON_SECRET].some(secret => {
    if (!secret) return false;
    const expected = Buffer.from(`Bearer ${secret}`);
    return authorization.length === expected.length && timingSafeEqual(authorization, expected);
  });
  if (!valid) {
    return new Response(null, { status: 401 });
  }
  if (new URL(request.url).searchParams.get("check") === "1") {
    return Response.json({ command: commandNoticeChannels(), gameTelegram: gameNoticeDeliveryReady() },
      { headers: { "Cache-Control": "no-store" } });
  }
  const results = (await Promise.all([deliverGameNoticeBatch(), deliverCommandNoticeBatch()])).filter(result => result !== null);
  const delivered = results.length > 0 && results.every(Boolean);
  return new Response(null, { status: delivered ? 204 : 503, headers: { "Cache-Control": "no-store" } });
}

export const GET = POST;
