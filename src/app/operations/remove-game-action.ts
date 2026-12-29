"use server";

import { revalidatePath } from "next/cache";
import { isGameId } from "@/lib/game-registration";
import type { Json } from "@/lib/supabase/database.types";
import { playerSession } from "@/lib/supabase/profile-session";

export type Removal = {
  state: "confirm" | "stale" | "mfa" | "removed" | "admin_only" | "running" | "linked" | "official" | "forbidden" | "error";
  details?: { title: string; entries: number; review: string | null; phase: string | null; ranked: boolean | null };
};

export async function removeGame(target: string, draft: boolean, expected?: Json): Promise<Removal> {
  if (!isGameId(target) || typeof draft !== "boolean") return { state: "forbidden" };
  const session = await playerSession();
  if (!session) return { state: "forbidden" };
  const { data, error } = await session.supabase.rpc("remove_game", { target, is_draft: draft, expected });
  if (error || !data) return { state: error?.code === "42501" ? "forbidden" : "error" };
  const result = data as Removal;
  if (result.state === "removed") {
    for (const path of ["/operations/builder", "/operations", "/operations/admin", "/games", "/account", "/account/arsenal", "/team"])
      revalidatePath(path);
    if (draft) revalidatePath(`/operations/builder/${target}`);
    else {
      revalidatePath(`/games/${target}`);
      revalidatePath(`/operations/${target}`);
    }
  }
  return result;
}
