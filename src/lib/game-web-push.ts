import "server-only";
import { createHash } from "node:crypto";
import webPush, { type PushSubscription } from "web-push";
import { telegramServiceClient } from "@/lib/telegram-server";
import { noticeHeading } from "@/lib/notification-copy";

export const gamePushDeviceCookie = "madzone-game-push";

function vapidDetails() {
  const publicKey = process.env.GAME_PUSH_VAPID_PUBLIC_KEY ?? "";
  const privateKey = process.env.GAME_PUSH_VAPID_PRIVATE_KEY ?? "";
  const subject = process.env.GAME_PUSH_VAPID_SUBJECT ?? "";
  const contactUrl = URL.parse(subject);
  const validContact = /^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/.test(subject)
    || (contactUrl?.protocol === "https:" && !contactUrl.username && !contactUrl.password);
  if (!/^B[A-Za-z0-9_-]{86}$/.test(publicKey) || !/^[A-Za-z0-9_-]{43}$/.test(privateKey)
    || !validContact || !process.env.SUPABASE_SECRET_KEY) return null;
  return { publicKey, privateKey, subject };
}

export function gamePushPublicKey() {
  return vapidDetails()?.publicKey ?? null;
}

export function gamePushSubscription(value: unknown): PushSubscription | null {
  if (typeof value !== "object" || !value || !("endpoint" in value) || typeof value.endpoint !== "string"
    || value.endpoint.length > 4096 || !("keys" in value) || typeof value.keys !== "object" || !value.keys
    || !("p256dh" in value.keys) || typeof value.keys.p256dh !== "string"
    || !("auth" in value.keys) || typeof value.keys.auth !== "string") return null;
  const { p256dh, auth } = value.keys;
  if (!/^B[A-Za-z0-9_-]{86}$/.test(p256dh) || !/^[A-Za-z0-9_-]{22}$/.test(auth)) return null;
  const url = URL.parse(value.endpoint);
  if (!url || url.protocol !== "https:" || url.port || url.username || url.password || url.hash) return null;
  const trusted = (url.hostname === "fcm.googleapis.com" && url.pathname.startsWith("/fcm/send/"))
    || (url.hostname === "updates.push.services.mozilla.com" && url.pathname.startsWith("/wpush/"))
    || url.hostname.endsWith(".push.apple.com") || /^wns2-[a-z0-9-]+\.notify\.windows\.com$/.test(url.hostname);
  return trusted ? { endpoint: url.href, keys: { p256dh, auth } } : null;
}

type PushJob = { audit: string; device: string; lease: string; game: string; expires: number; title: string; kind: string; subscription: unknown };

export async function sendNoticePush(subscription: PushSubscription, { title, body, path, key, expires }: {
  title: string; body: string; path: string; key: string; expires: number;
}) {
  const vapid = vapidDetails();
  if (!vapid) return "retry";
  const ttl = expires - Math.ceil(Date.now() / 1000);
  if (ttl <= 0) return "cancelled";
  const topic = createHash("sha256").update(key).digest("base64url").slice(0, 32);
  const payload = JSON.stringify({ title, body, path, tag: topic });
  try {
    await webPush.sendNotification(subscription, payload, { vapidDetails: vapid, TTL: ttl, timeout: 5000, topic });
    return "sent";
  } catch (error) {
    const status = error instanceof webPush.WebPushError ? error.statusCode : null;
    return status === 404 || status === 410 ? "gone"
      : status === null || status === 429 || status >= 500 ? "retry" : "failed";
  }
}

export async function deliverGamePushBatch() {
  const client = telegramServiceClient();
  if (!gamePushPublicKey() || !client) return false;
  const { data, error } = await client.rpc("claim_game_push_jobs", { batch_size: 12 }).abortSignal(AbortSignal.timeout(3500));
  if (error || !Array.isArray(data)) return false;
  const jobs = data as PushJob[];
  for (let offset = 0; offset < jobs.length; offset += 4) {
    await Promise.all(jobs.slice(offset, offset + 4).map(async job => {
      const subscription = gamePushSubscription(job.subscription);
      const args = { job: job.audit, device: job.device, lease: job.lease, endpoint: subscription?.endpoint ?? "" };
      let outcome = "failed";
      if (subscription) {
        const { data: allowed, error: authorizationError } = await client.rpc("can_send_game_push", args)
          .abortSignal(AbortSignal.timeout(3500));
        outcome = authorizationError ? "retry" : "cancelled";
        if (allowed) outcome = await sendNoticePush(subscription, {
          title: noticeHeading(job.kind, job.audit), body: job.title,
          path: `/games/${job.game}/${job.kind === "results_confirmed" ? "results" : "room"}`, key: job.audit, expires: job.expires,
        });
      }
      await client.rpc("finish_game_push_job", { ...args, outcome }).abortSignal(AbortSignal.timeout(3500));
    }));
  }
  return true;
}
