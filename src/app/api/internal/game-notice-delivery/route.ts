import { timingSafeEqual } from "node:crypto";
import { deliverGameNoticeBatch } from "@/lib/game-notice-delivery";

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authorization = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(secret ? `Bearer ${secret}` : "");
  if (!secret || authorization.length !== expected.length || !timingSafeEqual(authorization, expected)) {
    return new Response(null, { status: 401 });
  }
  const delivered = await deliverGameNoticeBatch();
  return new Response(null, { status: delivered ? 204 : 503, headers: { "Cache-Control": "no-store" } });
}

export const GET = POST;
