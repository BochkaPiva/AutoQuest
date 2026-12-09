import { isGameId } from "@/lib/game-registration";
import { serverSupabase } from "@/lib/supabase/server";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isGameId(id)) return new Response(null, { status: 404 });
  const supabase = await serverSupabase();
  const application = new URL(request.url).searchParams.get("application") === "1";
  const picture = await supabase?.rpc("team_picture", { id, application });
  if (!picture?.data || picture.error) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(Buffer.from(picture.data, "base64")), {
    headers: { "Content-Type": "image/webp", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
