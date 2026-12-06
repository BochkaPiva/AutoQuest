import { playerIsReady, normalizeHandle } from "@/lib/player-identity";
import { playerSession } from "@/lib/supabase/profile-session";

export async function GET(request: Request, { params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const nickname = normalizeHandle(handle);
  const version = new URL(request.url).searchParams.get("v");
  if (!nickname || !version || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(version)) return new Response(null, { status: 404 });
  const session = await playerSession();
  if (!session || session.error || !playerIsReady(session.profile)) return new Response(null, { status: 401 });
  const { data, error } = await session.supabase.rpc("player_avatar", { p_handle: nickname, p_version: version });
  if (error || typeof data !== "string") return new Response(null, { status: error ? 503 : 404 });
  return new Response(new Uint8Array(Buffer.from(data, "base64")), {
    headers: { "Content-Type": "image/webp", "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff" },
  });
}
