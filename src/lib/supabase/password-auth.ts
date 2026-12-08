import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { adminSupabase } from "./admin";

export function internalAddress(id: string) {
  return `${id}@accounts.madzone.invalid`;
}

export async function ensureAccountAddress(user: { id: string; email?: string }) {
  if (user.email) return true;
  const admin = adminSupabase();
  if (!admin) return false;
  const current = await admin.auth.admin.getUserById(user.id);
  if (current.error) return false;
  if (current.data.user.email) return true;
  const { error } = await admin.auth.admin.updateUserById(user.id, {
    email: internalAddress(user.id), email_confirm: true,
  });
  return !error;
}

export function validPassword(value: unknown): value is string {
  return typeof value === "string" && value.length >= 12 && Buffer.byteLength(value, "utf8") <= 72;
}

export async function allowPasswordRequest(
  client: NonNullable<ReturnType<typeof adminSupabase>>,
  scope: "signup" | "login" | "recovery" | "target",
  target?: string,
) {
  const request = await headers();
  const source = request.get("x-vercel-forwarded-for") ?? request.get("x-forwarded-for") ?? "local";
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) return false;
  const digest = createHmac("sha256", key).update(target ?? source.split(",")[0].trim()).digest("hex");
  const { data } = await client.rpc("allow_auth_request", { p_scope: scope, p_key: digest });
  return data === true;
}
