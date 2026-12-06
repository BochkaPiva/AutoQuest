import "server-only";
import { cookies } from "next/headers";
import { authCookieOptions } from "@/lib/config";

type EmailAttempt = { email: string; resendAt: number; expiresAt: number };
const cookie = "madzone-email-step";
const options = { ...authCookieOptions, path: "/sign-in" };
const attemptSeconds = 15 * 60;

export async function readEmailAttempt(): Promise<EmailAttempt | null> {
  const raw = (await cookies()).get(cookie)?.value;
  if (!raw) return null;
  try {
    const attempt = JSON.parse(raw) as EmailAttempt;
    return typeof attempt.email === "string" && Number.isFinite(attempt.resendAt)
      && attempt.expiresAt > Date.now() ? attempt : null;
  } catch {
    return null;
  }
}

export async function writeEmailAttempt(email: string): Promise<EmailAttempt> {
  const now = Date.now();
  const attempt = { email, resendAt: now + 60_000, expiresAt: now + attemptSeconds * 1000 };
  (await cookies()).set(cookie, JSON.stringify(attempt), { ...options, maxAge: attemptSeconds });
  return attempt;
}

export async function clearEmailAttempt() {
  (await cookies()).set(cookie, "", { ...options, maxAge: 0 });
}
