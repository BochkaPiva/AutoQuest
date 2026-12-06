import { playerSession } from "@/lib/supabase/profile-session";
import { playerIsReady } from "@/lib/player-identity";

const headers = { "Cache-Control": "private, no-store" };

export async function GET() {
  const session = await playerSession();
  if (!session || session.error || !playerIsReady(session.profile)) return Response.json({}, { status: 401, headers });
  const { data, error } = await session.supabase.rpc("player_telegram");
  return Response.json(data ?? {}, { status: error ? 503 : 200, headers });
}
