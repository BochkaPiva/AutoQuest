import { isGameId } from "@/lib/game-registration";
import { isGameMediaSlot } from "@/lib/game-media";
import { privateMediaHeaders, serveGameMedia, type StoredGameMedia } from "@/lib/game-media-server";
import { serverSupabase } from "@/lib/supabase/server";
import { miniRoomRpc, readMiniSession } from "@/lib/telegram-mini-server";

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
  const hint = query.get("hint");
  const history = query.has("history");
  if (!isGameId(game) || !Number.isInteger(stage) || stage < 1 || stage > 99 ||
    (!isGameMediaSlot(purpose) && !((purpose === "channel" || purpose === "story") && medium)) ||
    (medium !== null && !isGameId(medium)) || (hint !== null && (purpose !== "hint" || !isGameId(hint) || !medium || history)) ||
    (history && (!medium || !["intro", "riddle", "task"].includes(purpose))))
    return reply({ error: "not_found" }, 404);
  const mini = query.get("mini") === "1" ? await readMiniSession() : null;
  if (query.get("mini") === "1" && !mini) return reply({ error: "sign_in" }, 401);
  const supabase = mini ? null : await serverSupabase();
  if (!mini && !supabase) return reply({ error: "unavailable" }, 503);
  if (!medium) {
    const { data, error } = mini ? await miniRoomRpc(mini, game, "game_media_room", { stage, purpose })
      : await supabase!.rpc("game_media_room", { game, stage, purpose });
    if (error?.code === "42501") return reply(null);
    return error ? reply({ error: "unavailable" }, 503) : reply(data);
  }
  const { data, error } = mini
    ? await miniRoomRpc(mini, game, hint ? "game_sequenced_hint_media" : history ? "game_room_history_media" : "game_media_stream",
      { stage, purpose, medium, hint })
    : hint ? await supabase!.rpc("game_sequenced_hint_media", { game, stage, hint, medium })
      : await supabase!.rpc(history ? "game_room_history_media" : "game_media_stream", { game, stage, purpose, medium });
  if (error?.code === "42501" || !data && !error) return reply({ error: "not_found" }, 404);
  if (error) return reply({ error: "unavailable" }, 503);
  return serveGameMedia(request, data as StoredGameMedia);
}

export const HEAD = GET;
