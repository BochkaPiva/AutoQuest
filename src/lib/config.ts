export const productionOrigin = "https://madzonegame.ru";
export const recoveryHosts = ["madzone-live.vercel.app", "autoquest-beta.vercel.app"] as const;

/** Match both the browser's page and the destination, including the port on a local HTTPS proxy. */
export function isMediaOrigin(headers: Headers, configured = siteOrigin()) {
  const origin = headers.get("origin");
  const source = headers.get("sec-fetch-site");
  if (!configured || !origin || (source && source !== "same-origin")) return false;
  const url = URL.parse(origin);
  if (!url || url.origin !== origin || url.host !== headers.get("host")?.toLowerCase()) return false;
  return origin === configured || (configured === productionOrigin &&
    (origin === "https://play.madzonegame.ru" || recoveryHosts.some(host => origin === `https://${host}`)));
}

export function isMadzoneProduction() {
  return process.env.VERCEL_ENV === "production"
    && (process.env.VERCEL_PROJECT_ID === "prj_MHVZcb8dOr6mu3p4HHX9qxFzu3Hu"
      || process.env.VERCEL_PROJECT_PRODUCTION_URL === "madzonegame.ru");
}

export function supabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (url && key) return { url, key };
  if (!isMadzoneProduction()) return null;

  return {
    url: "https://tickgzqnbqmyihhzavta.supabase.co",
    key: "sb_publishable_mEysqxhUexQA_LjtTRLQ-w_K2LNBO4m",
  };
}

export const authCookieOptions = {
  path: "/",
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
} as const;

export function siteOrigin() {
  const value = process.env.AUTOQUEST_URL ?? (isMadzoneProduction() ? productionOrigin
    : process.env.NODE_ENV === "development" ? "http://localhost:3000" : "");
  try {
    const url = new URL(value);
    const local = process.env.NODE_ENV === "development"
      && url.protocol === "http:"
      && (url.hostname === "localhost" || url.hostname === "127.0.0.1");
    return url.protocol === "https:" || local ? url.origin : null;
  } catch {
    return null;
  }
}
