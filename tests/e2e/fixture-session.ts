import { createHmac } from "node:crypto";
import type { BrowserContext } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";

export function login(context: BrowserContext, origin: string, account: string, withTotp = false) {
  return signInFixture(context, origin, `notices-${account}@example.test`, "local-command-notices-only", withTotp);
}
export function testTotp() {
  // Base32 fixture JBSWY3DPEHPK3PXP decoded to bytes.
  const secret = Buffer.from("48656c6c6f21deadbeef", "hex");
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac("sha1", secret).update(counter).digest();
  const offset = digest[digest.length - 1] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

export async function signInFixture(context: BrowserContext, origin: string, email: string, password: string, withTotp = false) {
  const cookies: { name: string; value: string }[] = [];
  const client = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: { getAll: () => cookies, setAll: (next) => { cookies.splice(0, cookies.length, ...next); } },
  });
  const login = await client.auth.signInWithPassword({ email, password });
  if (login.error) throw login.error;
  if (withTotp) {
    const factors = await client.auth.mfa.listFactors();
    const factorId = factors.data?.totp[0]?.id;
    if (!factorId) throw new Error("Missing local notification test factor");
    const verification = await client.auth.mfa.challengeAndVerify({ factorId, code: testTotp() });
    if (verification.error) throw verification.error;
  }
  await context.addCookies(cookies.filter(cookie => cookie.value)
    .map(({ name, value }) => ({ name, value, url: origin, httpOnly: true })));
}
