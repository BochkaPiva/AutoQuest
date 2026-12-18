import type { NextRequest } from "next/server";
import { isGameId } from "@/lib/game-registration";
import type { LocationCatalog, LocationInput } from "@/lib/locations";
import { serverSupabase } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const maxBytes = 48_000;

function failure(error: "format" | "sign_in" | "forbidden" | "conflict" | "unavailable") {
  const status = { format: 422, sign_in: 401, forbidden: 403, conflict: 409, unavailable: 503 }[error];
  return Response.json({ error }, { status, headers });
}

async function locationSession() {
  const supabase = await serverSupabase();
  if (!supabase) return failure("unavailable");
  const { data, error } = await supabase.auth.getClaims();
  if (error?.name === "AuthRetryableFetchError" || (error?.status ?? 0) >= 500) return failure("unavailable");
  if (!data?.claims.sub || data.claims.is_anonymous) return failure("sign_in");
  return supabase;
}

export async function GET(request: NextRequest) {
  const supabase = await locationSession();
  if (supabase instanceof Response) return supabase;
  const tag = request.headers.get("if-none-match")?.match(/^(?:W\/)?"([0-9a-f]{32})"$/)?.[1];
  // The RPC rechecks assignments and MFA even when the browser already has a copy.
  const { data, error } = await supabase.rpc("location_catalog", { known_version: tag ?? "" });
  if (error?.code === "42501") return failure("forbidden");
  if (error || !data) return failure("unavailable");
  const { version, cities, locations } = data as LocationCatalog & { version: string };
  const options = { headers: { ...headers, ETag: '"' + version + '"' } };
  if (version === tag) return new Response(null, { ...options, status: 304 });
  return Response.json({ cities, locations }, options);
}

export async function POST(request: NextRequest) {
  const host = request.headers.get("host");
  if (!host || request.headers.get("origin") !== request.nextUrl.protocol + "//" + host ||
    request.headers.get("sec-fetch-site") === "cross-site") return failure("forbidden");
  if (!/^application\/json(?:;|$)/i.test(request.headers.get("content-type") ?? "") ||
    Number(request.headers.get("content-length")) > maxBytes) return failure("format");

  const supabase = await locationSession();
  if (supabase instanceof Response) return supabase;
  const bytes = await request.arrayBuffer().catch(() => null);
  if (!bytes || bytes.byteLength > maxBytes) return failure("format");
  let input: { action?: unknown; id?: unknown; revision?: unknown; location?: LocationInput } | null;
  try { input = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
  catch { return failure("format"); }
  const { action, id, revision, location } = input ?? {};
  if ((action !== "save" && action !== "archive") || !isGameId(id) ||
    typeof revision !== "number" || !Number.isInteger(revision) || revision < 0 || revision > 2_147_483_646)
    return failure("format");
  // Field types, bounds, city access and the expected revision are enforced in the same DB transaction.
  if (action === "save") {
    const url = typeof location?.url === "string" ? URL.parse(location.url) : null;
    if (!url || url.protocol !== "https:" || url.username || url.password) return failure("format");
  }
  const { data, error } = await supabase.rpc("change_location", {
    action, location_id: id, expected_revision: revision, payload: action === "save" ? location ?? null : null,
  });
  if (error?.code === "42501") return failure("forbidden");
  if (error?.message === "location_conflict") return failure("conflict");
  if (error?.code.startsWith("22") || error?.code.startsWith("23")) return failure("format");
  if (error || !data) return failure("unavailable");
  return Response.json(data, { headers });
}
