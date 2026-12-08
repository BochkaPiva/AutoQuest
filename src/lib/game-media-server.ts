import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseConfig } from "./config";
import { gameMediaBucket, type GameMedia } from "./game-media";

export type StoredGameMedia = GameMedia & { path: string; ready?: boolean };
export const privateMediaHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export function mediaStorage() {
  const config = supabaseConfig();
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!config || !key) return null;
  const origin = new URL(config.url);
  const direct = new URL(config.url);
  if (/^[a-z0-9]+\.supabase\.co$/.test(direct.hostname)) {
    direct.hostname = direct.hostname.replace(".supabase.co", ".storage.supabase.co");
  }
  const client = createClient(origin.origin, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  return {
    client,
    bucket: client.storage.from(gameMediaBucket),
    uploadEndpoint: new URL("/storage/v1/upload/resumable/sign", direct).href,
    fetchObject(path: string, method: "GET" | "HEAD", range: string | null, signal?: AbortSignal) {
      const object = path.split("/").map(encodeURIComponent).join("/");
      const headers = new Headers({ apikey: key, Authorization: `Bearer ${key}` });
      if (range) headers.set("Range", range);
      return fetch(new URL(`/storage/v1/object/authenticated/${gameMediaBucket}/${object}`, origin), {
        method, headers, signal, cache: "no-store", redirect: "error",
      });
    },
  };
}

export async function serveGameMedia(request: Request, asset: StoredGameMedia) {
  const storage = mediaStorage();
  if (!storage) return new Response(null, { status: 503, headers: privateMediaHeaders });
  try {
    const upstream = await storage.fetchObject(asset.path, request.method === "HEAD" ? "HEAD" : "GET",
      request.headers.get("Range"), request.signal);
    if (!upstream.ok && upstream.status !== 416) {
      await upstream.body?.cancel();
      return new Response(null, { status: upstream.status === 404 ? 404 : 503, headers: privateMediaHeaders });
    }
    const headers = new Headers({
      ...privateMediaHeaders,
      "Content-Type": asset.mime,
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Accept-Ranges": "bytes",
    });
    for (const header of ["Content-Range", "Content-Length"]) {
      const value = upstream.headers.get(header);
      if (value) headers.set(header, value);
    }
    if (upstream.status === 416) {
      await upstream.body?.cancel();
      headers.delete("Content-Length");
      if (!headers.has("Content-Range")) headers.set("Content-Range", `bytes */${asset.bytes}`);
      return new Response(null, { status: 416, headers });
    }
    return new Response(upstream.body, { status: upstream.status, headers });
  } catch {
    return new Response(null, { status: 503, headers: privateMediaHeaders });
  }
}
