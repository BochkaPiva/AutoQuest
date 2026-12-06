import { demoDuration } from "@/lib/demo-stages";
import { normalizeGameCode } from "@/lib/game-code";
import { playerIsReady } from "@/lib/player-identity";
import { playerSession } from "@/lib/supabase/profile-session";

const codes = ["STR73", "AM9K7"] as const;
const uncached = { headers: { "Cache-Control": "no-store" } };

export async function GET() {
  const session = await playerSession();
  if (!session || session.error || !playerIsReady(session.profile)) {
    return Response.json({ status: "unavailable" }, { ...uncached, status: session ? 403 : 401 });
  }
  const now = Date.now();
  return Response.json({ now, deadline: now + demoDuration }, uncached);
}

export async function POST(request: Request) {
  const session = await playerSession();
  if (!session || session.error || !playerIsReady(session.profile)) {
    return Response.json({ status: "unavailable" }, { ...uncached, status: session ? 403 : 401 });
  }
  const input = await request.json().catch(() => null);
  const index = input?.index;
  const code = input?.code;
  if (!Number.isInteger(index) || index < 0 || index >= codes.length || typeof code !== "string") {
    return Response.json({ status: "unavailable" }, { ...uncached, status: 400 });
  }

  const normalized = normalizeGameCode(code);
  if (!normalized) return Response.json({ status: "format" }, uncached);
  if (normalized === codes[index]) return Response.json({ status: "correct" }, uncached);
  if (codes.slice(0, index).some((previous) => previous === normalized)) {
    return Response.json({ status: "duplicate" }, uncached);
  }
  return Response.json({ status: "incorrect" }, uncached);
}
