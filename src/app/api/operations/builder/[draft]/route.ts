import { revalidatePath } from "next/cache";
import type { NextRequest } from "next/server";
import type { BuilderPayload, BuilderWorkspace } from "@/lib/game-builder";
import { isGameId } from "@/lib/game-registration";
import { serverSupabase } from "@/lib/supabase/server";

type Context = { params: Promise<{ draft: string }> };
const maxBodyBytes = 512_000;

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function draftSession(context: Context) {
  const { draft } = await context.params;
  if (!isGameId(draft)) return { failure: reply({ error: "not_found" }, 404) } as const;
  const supabase = await serverSupabase();
  if (!supabase) return { failure: reply({ error: "unavailable" }, 503) } as const;
  const session = await supabase.auth.getClaims();
  if (session.error?.name === "AuthRetryableFetchError" || (session.error?.status ?? 0) >= 500)
    return { failure: reply({ error: "unavailable" }, 503) } as const;
  if (!session.data?.claims.sub || session.data.claims.is_anonymous) return { failure: reply({ error: "sign_in" }, 401) } as const;
  return { draft, supabase, player: session.data.claims.sub } as const;
}

export async function GET(_request: NextRequest, context: Context) {
  const session = await draftSession(context);
  if (session.failure) return session.failure;
  const { data, error } = await session.supabase.rpc("game_builder_workspace", { draft: session.draft });
  if (error?.code === "42501") return reply({ error: "forbidden" }, 403);
  if (error) return reply({ error: "unavailable" }, 503);
  const snapshot = (data as BuilderWorkspace | null)?.draft;
  return snapshot ? reply(snapshot) : reply({ error: "forbidden" }, 403);
}

export async function PATCH(request: NextRequest, context: Context) {
  const host = request.headers.get("host");
  if (!host || request.headers.get("origin") !== `${request.nextUrl.protocol}//${host}` ||
    request.headers.get("sec-fetch-site") === "cross-site")
    return reply({ error: "forbidden" }, 403);
  if (!request.headers.get("content-type")?.startsWith("application/json") ||
    Number(request.headers.get("content-length")) > maxBodyBytes) return reply({ error: "invalid" }, 422);

  const session = await draftSession(context);
  if (session.failure) return session.failure;
  const bytes = await request.arrayBuffer().catch(() => null);
  if (!bytes || bytes.byteLength > maxBodyBytes) return reply({ error: "invalid" }, 422);
  let data: { version?: unknown; payload?: BuilderPayload; player?: unknown } | null;
  try { data = JSON.parse(new TextDecoder().decode(bytes)); }
  catch { return reply({ error: "invalid" }, 422); }
  if (!data || typeof data.version !== "number" || !Number.isInteger(data.version) ||
    data.version < 1 || data.version > 2_147_483_647 || !Array.isArray(data.payload?.stages))
    return reply({ error: "invalid" }, 422);
  if (data.player !== session.player) return reply({ error: "sign_in" }, 401);

  const result = await session.supabase.rpc("game_builder_save", {
    draft: session.draft, expected_version: data.version, payload: data.payload,
  });
  if (result.error) {
    const { message, code } = result.error;
    if (message === "builder_conflict" || message === "builder_locked")
      return reply({ error: message === "builder_locked" ? "locked" : "conflict" }, 409);
    if (code === "42501") return reply({ error: "forbidden" }, 403);
    if (code.startsWith("22") || code.startsWith("23") || message === "builder_invalid_payload" || message === "builder_invalid_media")
      return reply({ error: message === "builder_invalid_media" ? "invalid_media" : "invalid" }, 422);
    return reply({ error: "unavailable" }, 503);
  }
  revalidatePath("/operations/builder");
  return reply({ version: result.data });
}
