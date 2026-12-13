import { gameNoticeDeliveryReady } from "@/lib/game-notice-delivery";
import { isGameId } from "@/lib/game-registration";
import { serverSupabase } from "@/lib/supabase/server";

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request: Request, { params }: { params: Promise<{ game: string }> }) {
  const { game } = await params;
  if (!isGameId(game)) return reply({ error: "not_found" }, 404);
  const supabase = await serverSupabase();
  if (!supabase) return reply({ error: "unavailable" }, 503);
  const claims = await supabase.auth.getClaims();
  if (claims.error?.name === "AuthRetryableFetchError" || (claims.error?.status ?? 0) >= 500)
    return reply({ error: "unavailable" }, 503);
  if (!claims.data?.claims.sub || claims.data.claims.is_anonymous) return reply({ error: "sign_in" }, 401);

  const query = new URL(request.url).searchParams;
  const team = query.get("team");
  if (team !== null) {
    const stage = query.get("stage");
    if (!isGameId(team) || stage !== null && !/^[1-9]\d?$/.test(stage)) return reply({ error: "not_found" }, 404);
    const result = await supabase.rpc("game_operator_team_stages", stage === null ? { game, team } : { game, team, stage: Number(stage) });
    if (result.error) return reply({ error: result.error.code === "42501" ? "forbidden" : "unavailable" },
      result.error.code === "42501" ? 403 : 503);
    return result.data ? reply(result.data) : reply({ error: "not_found" }, 404);
  }

  const [snapshot, delivery] = await Promise.all([
    supabase.rpc("game_operation_workspace", { game }),
    gameNoticeDeliveryReady() ? supabase.rpc("game_telegram_delivery", { game }) : null,
  ]);
  if (snapshot.error?.code === "42501" || (!snapshot.error && !snapshot.data)) return reply({ error: "forbidden" }, 403);
  if (snapshot.error) return reply({ error: "unavailable" }, 503);
  return reply({ workspace: snapshot.data, telegramDelivery: delivery?.error ? undefined : delivery?.data ?? [],
    deliveryFailed: Boolean(delivery?.error) });
}
