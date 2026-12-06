import { normalizeHandle } from "@/lib/player-identity";
import { playerSession } from "@/lib/supabase/profile-session";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const session = await playerSession();
  if (!session) return Response.json({}, { status: 401, headers });
  if (session.error) return Response.json({}, { status: 503, headers });
  const search = new URL(request.url).searchParams;
  if (search.get("resource") === "cities") {
    const { data, error } = await session.supabase.rpc("game_cities");
    return Response.json(error ? {} : { cities: data ?? [] }, { status: error ? 503 : 200, headers });
  }
  const handle = normalizeHandle(search.get("handle"));
  if (!handle) return Response.json({}, { status: 400, headers });
  const { data, error } = await session.supabase.rpc("player_handle_available", { p_handle: handle });
  return Response.json(error ? {} : { available: data === true }, { status: error ? 503 : 200, headers });
}
