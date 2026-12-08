import { isGameId } from "@/lib/game-registration";
import { isGameMediaSlot } from "@/lib/game-media";
import { privateMediaHeaders, serveGameMedia, type StoredGameMedia } from "@/lib/game-media-server";
import { serverSupabase } from "@/lib/supabase/server";

type Context = { params: Promise<{ game: string }> };

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: privateMediaHeaders });
}

export async function GET(request: Request, { params }: Context) {
  const { game } = await params;
  const query = new URL(request.url).searchParams;
  const stage = Number(query.get("stage"));
  const purpose = query.get("slot");
  const medium = query.get("file");
  if (!isGameId(game) || !Number.isInteger(stage) || stage < 1 || stage > 99 || !isGameMediaSlot(purpose) ||
    (medium !== null && !isGameId(medium))) return reply({ error: "not_found" }, 404);
  const supabase = await serverSupabase();
  if (!supabase) return reply({ error: "unavailable" }, 503);
  if (!medium) {
    const { data, error } = await supabase.rpc("game_media_room", { game, stage, purpose });
    if (error?.code === "42501") return reply(null);
    return error ? reply({ error: "unavailable" }, 503) : reply(data);
  }
  const { data, error } = await supabase.rpc("game_media_stream", { game, stage, purpose, medium });
  if (error?.code === "42501" || !data && !error) return reply({ error: "not_found" }, 404);
  if (error) return reply({ error: "unavailable" }, 503);
  return serveGameMedia(request, data as StoredGameMedia);
}

export const HEAD = GET;
