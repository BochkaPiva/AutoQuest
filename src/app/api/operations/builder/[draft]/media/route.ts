import { fileTypeFromBuffer } from "file-type";
import { siteOrigin } from "@/lib/config";
import { isGameId } from "@/lib/game-registration";
import { gameMediaLimit, isGameMediaMime, isGameMediaSlot, type GameMedia } from "@/lib/game-media";
import { mediaStorage, privateMediaHeaders, serveGameMedia, type StoredGameMedia } from "@/lib/game-media-server";
import { serverSupabase } from "@/lib/supabase/server";
import { jsonObject } from "@/lib/supabase/json";

type Context = { params: Promise<{ draft: string }> };
type Storage = NonNullable<ReturnType<typeof mediaStorage>>;

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: privateMediaHeaders });
}

async function fileMatches(storage: Storage, asset: StoredGameMedia) {
  const sample = new Uint8Array(Math.min(asset.bytes, 16_384));
  const response = await storage.fetchObject(asset.path, "GET", `bytes=0-${sample.length - 1}`, AbortSignal.timeout(8000));
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    return false;
  }
  const reader = response.body.getReader();
  let length = 0;
  try {
    while (length < sample.length) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = value.subarray(0, sample.length - length);
      sample.set(chunk, length);
      length += chunk.length;
    }
  } finally { await reader.cancel(); }
  const detected = await fileTypeFromBuffer(sample.subarray(0, length)).catch(() => undefined);
  return detected?.mime === asset.mime || (detected?.ext === "m4a" && asset.mime === "audio/mp4");
}

export async function POST(request: Request, { params }: Context) {
  if (request.headers.get("origin") !== siteOrigin() || request.headers.get("sec-fetch-site") === "cross-site")
    return reply({ error: "forbidden" }, 403);
  if (!request.headers.get("content-type")?.startsWith("application/json")) return reply({ error: "format" }, 415);
  const [{ draft }, data] = await Promise.all([params, request.json().catch(() => null)]);
  if (!isGameId(draft) || !isGameId(data?.id)) return reply({ error: "format" }, 400);
  const supabase = await serverSupabase();
  const storage = mediaStorage();
  if (!supabase || !storage) return reply({ error: "unavailable" }, 503);
  const session = await supabase.auth.getClaims();
  if (!session.data?.claims.sub || session.data.claims.is_anonymous) return reply({ error: "sign_in" }, 401);
  const medium = data.id.toLowerCase();
  if (data.action === "prepare") {
    const { mime, bytes, stage, slot } = data;
    if (!isGameId(stage) || !isGameMediaMime(mime) || (slot !== "channel" && (!isGameMediaSlot(slot) || mime === "application/pdf")) ||
      !Number.isInteger(bytes) || bytes < 1 || bytes > gameMediaLimit(mime)) return reply({ error: "format" }, 422);
    const reservation = await supabase.rpc("game_media_reserve", { draft, medium, stage, slot, mime, bytes });
    if (reservation.error) {
      const { code, message } = reservation.error;
      if (code === "42501") return reply({ error: "forbidden" }, 403);
      if (message === "builder_locked") return reply({ error: "locked" }, 409);
      return reply({ error: "unavailable" }, 503);
    }
    if (jsonObject(reservation.data)?.ready === true) return reply({ media: reservation.data as GameMedia });
    const path = `${draft.toLowerCase()}/${medium}`;
    if (data.resume === true) {
      const object = await storage.fetchObject(path, "HEAD", null).catch(() => null);
      if (object?.ok) return reply({ uploaded: true });
    }
    const signed = await storage.bucket.createSignedUploadUrl(path, { upsert: false });
    if (signed.error || !signed.data) return reply({ error: "unavailable" }, 503);
    return reply({ endpoint: storage.uploadEndpoint, path, token: signed.data.token, url: signed.data.signedUrl });
  }
  if (data.action !== "finish") return reply({ error: "format" }, 400);
  const author = await supabase.rpc("game_media_author", { draft, medium, writing: true });
  if (author.error) return reply({ error: "unavailable" }, 503);
  const asset = author.data as StoredGameMedia | null;
  if (!asset) return reply({ error: "forbidden" }, 403);
  if (!asset.ready) {
    try {
      if (!(await fileMatches(storage, asset))) return reply({ error: "invalid_file" }, 422);
      const check = await storage.client.rpc("game_media_verify", { medium });
      if (check.error) return reply({ error: "unavailable" }, 503);
      if (check.data !== true) return reply({ error: "invalid_file" }, 422);
    } catch { return reply({ error: "unavailable" }, 503); }
  }
  return reply({ media: { id: asset.id, mime: asset.mime, bytes: asset.bytes } satisfies GameMedia });
}

export async function GET(request: Request, { params }: Context) {
  const { draft } = await params;
  const medium = new URL(request.url).searchParams.get("file");
  if (!isGameId(draft) || !isGameId(medium)) return reply({ error: "not_found" }, 404);
  const supabase = await serverSupabase();
  if (!supabase) return reply({ error: "unavailable" }, 503);
  const { data, error } = await supabase.rpc("game_media_author", { draft, medium });
  if (error?.code === "42501" || !data && !error) return reply({ error: "not_found" }, 404);
  if (error) return reply({ error: "unavailable" }, 503);
  return serveGameMedia(request, data as StoredGameMedia);
}

export const HEAD = GET;
