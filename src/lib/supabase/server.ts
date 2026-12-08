import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import { authCookieOptions, supabaseConfig } from "@/lib/config";
import type { Database } from "./database";

export async function isCanonicalAuthRequest(origin: string) {
  const request = await headers();
  const formOrigin = request.get("origin");
  return request.get("host")?.toLowerCase() === new URL(origin).host
    && (formOrigin === null || formOrigin === origin);
}

export async function serverSupabase() {
  const config = supabaseConfig();
  if (!config) return null;

  const cookieStore = await cookies();
  return createServerClient<Database>(config.url, config.key, {
    cookieOptions: authCookieOptions,
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // For server components, the proxy refreshes the session.
        }
      },
    },
  });
}
