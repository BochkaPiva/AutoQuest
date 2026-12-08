import "server-only";
import { redirect } from "next/navigation";
import { authDestination, profileSetupUrl, secondFactorUrl, signInUrl } from "@/lib/auth-destination";
import { playerIsReady, type PlayerProfile } from "@/lib/player-identity";
import { serverSupabase } from "./server";

type Client = NonNullable<Awaited<ReturnType<typeof serverSupabase>>>;

async function loadProfile(supabase: Client) {
  const { data, error } = await supabase.from("profiles").select("nickname, display_name, home_city").maybeSingle();
  return { profile: data as PlayerProfile | null, error };
}

export async function playerSession() {
  const supabase = await serverSupabase();
  if (!supabase) return null;
  const session = await supabase.auth.getClaims();
  const claims = session.data?.claims;
  const userId = claims?.sub;
  if (!userId || claims.is_anonymous === true) return null;
  return { supabase, userId, ...await loadProfile(supabase) };
}

export async function requirePlayer(destination: string) {
  const session = await playerSession();
  if (!session) redirect(signInUrl(destination));
  if (session.error) redirect("/account");
  if (!playerIsReady(session.profile)) redirect(profileSetupUrl(destination));
  return session;
}

export async function destinationAfterSignIn(
  supabase: Client,
  next: unknown,
): Promise<string> {
  const destination = authDestination(next);
  const [{ profile, error }, assurance] = await Promise.all([loadProfile(supabase), supabase.auth.mfa.getAuthenticatorAssuranceLevel()]);
  if (error) return "/account";
  if (!playerIsReady(profile)) return profileSetupUrl(destination);
  const level = assurance.data;
  return level?.currentLevel === "aal1" && level.nextLevel === "aal2" ? secondFactorUrl(destination) : destination;
}
