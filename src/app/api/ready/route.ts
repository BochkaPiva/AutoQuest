import { supabaseConfig } from "@/lib/config";

export async function GET() {
  const config = supabaseConfig();

  async function check(path: string, database = false) {
    if (!config) return false;
    try {
      const response = await fetch(new URL(path, config.url), {
        headers: { apikey: config.key },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(3500),
      });
      if (database && response.ok) {
        const cities: unknown = await response.json();
        return Array.isArray(cities);
      }
      await response.body?.cancel();
      return response.ok;
    } catch {
      return false;
    }
  }

  const [database, auth, storage] = await Promise.all([
    check("/rest/v1/rpc/game_cities", true),
    check("/auth/v1/health"),
    check("/storage/v1/status"),
  ]);
  const ok = database && auth && storage;
  return Response.json({ ok, database, auth, storage }, {
    status: ok ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
