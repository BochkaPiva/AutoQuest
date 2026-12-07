import { auditCategories, type AuditCategory } from "@/lib/game-operations";
import { isGameId } from "@/lib/game-registration";
import { serverSupabase } from "@/lib/supabase/server";

function reply(body: unknown, status: number) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request: Request, { params }: { params: Promise<{ game: string }> }) {
  const { game } = await params;
  if (!isGameId(game)) return reply({ error: "not_found" }, 404);
  const query = new URL(request.url).searchParams;
  const category = (query.get("category") ?? "all") as AuditCategory;
  const team = query.get("team");
  const beforeAt = query.get("beforeAt");
  const beforeId = query.get("beforeId");
  if (!auditCategories.includes(category) || (team !== null && !isGameId(team))
    || ((beforeAt === null) !== (beforeId === null))
    || (beforeAt !== null && (beforeAt.length > 40 || !Number.isFinite(Date.parse(beforeAt))))
    || (beforeId !== null && (!/^\d{1,19}$/.test(beforeId) || BigInt(beforeId) > 9223372036854775807n))) {
    return reply({ error: "invalid_filter" }, 400);
  }
  const supabase = await serverSupabase();
  if (!supabase) return reply({ error: "unavailable" }, 503);
  const session = await supabase.auth.getClaims();
  if (!session.data?.claims.sub) return reply({ error: "sign_in" }, 401);
  const { data, error } = await supabase.rpc("game_audit_page", {
    game, category, team, before_at: beforeAt, before_id: beforeId,
  });
  if (error) return reply({ error: "unavailable" }, 503);
  return data ? reply(data, 200) : reply({ error: "forbidden" }, 403);
}
