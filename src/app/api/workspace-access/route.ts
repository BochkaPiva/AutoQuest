import { isGameId } from "@/lib/game-registration";
import type { BuilderWorkspace } from "@/lib/game-builder";
import type { CityAdministration } from "@/lib/city-administration";
import { canOpenDispatch } from "@/lib/game-operations";
import { playerIsReady } from "@/lib/player-identity";
import { playerSession } from "@/lib/supabase/profile-session";
import { workspaceFor } from "@/lib/workspace-path";

function reply(status: number) {
  return new Response(null, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request: Request) {
  const path = new URL(request.url).searchParams.get("path") ?? "";
  const space = workspaceFor(path);
  const segments = path.split("/");
  const game = segments[2];
  if (!space || space === "platform" || path.length > 100) return reply(400);

  const session = await playerSession();
  if (!session) return reply(401);
  if (session.error) return reply(503);
  if (!playerIsReady(session.profile)) return reply(403);
  if (space === "settings") return reply(204);
  const { supabase } = session;
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(2800)]);
  if (space === "builder") {
    const draft = segments[3];
    if (path !== "/operations/builder" && (!isGameId(draft) || segments.length !== 4)) return reply(400);
    const { data, error } = await supabase.rpc("game_builder_workspace", { draft }).abortSignal(signal);
    const workspace = data as BuilderWorkspace | null;
    return reply(error ? 503 : (draft ? workspace?.draft : workspace?.cities.length) ? 204 : 403);
  }
  if (space === "command") {
    if (path !== "/operations/admin") return reply(400);
    const { data, error } = await supabase.rpc("city_admin_workspace").abortSignal(signal);
    const workspace = data as CityAdministration | null;
    return reply(error ? 503 : workspace?.owner || workspace?.hasAdminRole || workspace?.invites.length ? 204 : 403);
  }
  if (path === "/operations") {
    const [operators, builder] = await Promise.all([
      supabase.rpc("operator_games").abortSignal(signal),
      supabase.rpc("game_builder_workspace").abortSignal(signal),
    ]);
    if (canOpenDispatch(operators.data, builder.data as BuilderWorkspace | null)) return reply(204);
    return reply(operators.error || builder.error ? 503 : 403);
  }
  if (!isGameId(game) || (space === "dispatch" && segments.length !== 3)) return reply(400);
  const { data, error } = await supabase.rpc(space === "room" ? "game_room" : "game_operation_workspace", { game })
    .abortSignal(signal);
  return reply(error ? (error.code === "42501" ? 403 : 503) : data ? 204 : 403);
}
