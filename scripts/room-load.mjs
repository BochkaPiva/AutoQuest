import { createServerClient } from "@supabase/ssr";
import { setTimeout as sleep } from "node:timers/promises";

const origin = new URL(process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3462");
const database = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? origin);
for (const url of [origin, database]) {
  if (url.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(url.hostname)) {
    throw new Error("Run the room load test against local HTTP fixtures.");
  }
}
const clients = Number(process.argv[2] ?? 100);
const seconds = Number(process.argv[3] ?? 20);
if (!Number.isInteger(clients) || clients < 1 || clients > 200 ||
  !Number.isInteger(seconds) || seconds < 5 || seconds > 120) throw new Error("Use 1–200 readers and 5–120 seconds.");

let cookies = [];
const auth = createServerClient(database.href, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
  cookies: { getAll: () => cookies, setAll: next => { cookies = next; } },
});
const login = await auth.auth.signInWithPassword({
  email: "offline-room@example.test", password: "local-offline-room-only",
});
if (login.error) throw new Error("Load supabase/tests/onboarding-fixture.sql in the local database first.");
const endpoint = new URL("/api/games/d1150000-0000-4000-8000-000000000203/room", origin);
const headers = { cookie: cookies.map(({ name, value }) => `${name}=${encodeURIComponent(value)}`).join("; ") };

async function room(body) {
  const response = await fetch(endpoint, {
    method: body ? "POST" : "GET",
    headers: body ? { ...headers, "Content-Type": "application/json", Origin: origin.origin } : headers,
    body: body && JSON.stringify(body),
    redirect: "error", signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error(`Room responded with HTTP ${response.status}.`);
  return response.json();
}

const initial = await room();
if (initial.phase !== "active" || initial.stage?.position !== 1 || initial.found !== 0) {
  throw new Error("Reset the local onboarding fixture before each load run.");
}
const interval = 2500;
const samples = [];
const failures = [];
const end = performance.now() + seconds * 1000;
await Promise.all(Array.from({ length: clients }, async (_, index) => {
  await sleep(index * interval / clients);
  while (performance.now() < end) {
    const started = performance.now();
    try {
      if ((await room()).phase !== "active") throw new Error("The fixture is no longer active.");
      samples.push(performance.now() - started);
    } catch (error) {
      failures.push(error.message);
    }
    await sleep(Math.max(0, Math.min(end, started + interval) - performance.now()));
  }
}));
samples.sort((a, b) => a - b);
const percentile = fraction => Math.round(samples[Math.ceil(samples.length * fraction) - 1] ?? 0);
const burst = await Promise.all(Array.from({ length: 12 }, () => room({ stage: 1, code: "OF001" })));
const verdicts = Object.fromEntries([...new Set(burst.map(reply => reply.result))].map(verdict =>
  [verdict, burst.filter(reply => reply.result === verdict).length]));
const final = await room();
console.log(JSON.stringify({
  clients, seconds, reads: samples.length, readErrors: failures.length, firstError: failures[0],
  p50Ms: percentile(.5), p95Ms: percentile(.95), p99Ms: percentile(.99), burst: verdicts, found: final.found,
}, null, 2));
if (failures.length || !samples.length || verdicts.accepted !== 1 || final.found !== 1 ||
  burst.some(reply => !["accepted", "duplicate", "rate_limited"].includes(reply.result))) process.exitCode = 1;
