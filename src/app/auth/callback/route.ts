import { NextResponse, type NextRequest } from "next/server";
import { serverSupabase } from "@/lib/supabase/server";
import { siteOrigin } from "@/lib/config";

export async function GET(request: NextRequest) {
  const origin = siteOrigin();
  if (!origin) return new Response("Auth unavailable", { status: 503 });

  const failure = new URL("/sign-in?status=callback", origin);
  const code = request.nextUrl.searchParams.get("code");
  const supabase = await serverSupabase();
  if (!code || !supabase) return NextResponse.redirect(failure);

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  return NextResponse.redirect(error ? failure : new URL("/account", origin));
}
