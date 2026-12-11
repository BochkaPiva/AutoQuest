import { serverSupabase } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const needle = new URL(request.url).searchParams.get("q")?.trim().toLowerCase();
  if (!needle || !/^[a-z0-9_]{2,24}$/.test(needle)) return Response.json([], { headers });
  const supabase = await serverSupabase();
  const claims = await supabase?.auth.getClaims();
  if (!supabase || !claims?.data?.claims.sub) return new Response(null, { status: 401, headers });

  const { data, error } = await supabase.rpc("team_invite_candidates", { needle }).abortSignal(request.signal);
  if (error) return new Response(null, { status: error.code === "42501" ? 403 : 503, headers });
  return Response.json(data, { headers });
}
