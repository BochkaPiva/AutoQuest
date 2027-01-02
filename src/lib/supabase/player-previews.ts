import "server-only";
import type { PlayerPreviews } from "../player-card";
import type { requirePlayer } from "./profile-session";

// One call per hundred distinct handles. If cosmetics are unavailable, the
// underlying roster, score and profile links remain usable.
export async function playerPreviews(
  supabase: Awaited<ReturnType<typeof requirePlayer>>["supabase"],
  names: (string | null)[],
): Promise<PlayerPreviews> {
  const handles = [...new Set(names.filter((name): name is string => !!name))];
  const pages = Array.from({ length: Math.ceil(handles.length / 100) }, (_, index) =>
    supabase.rpc("player_previews", { handles: handles.slice(index * 100, index * 100 + 100) }));
  const batches = await Promise.all(pages);
  return Object.fromEntries(batches.flatMap(({ data }) => Object.entries((data as PlayerPreviews | null) ?? {})));
}
