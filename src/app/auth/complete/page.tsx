import { redirect } from "next/navigation";
import { AuthWorkspaceArrival } from "@/components/workspace-transition";
import { authDestination, signInUrl } from "@/lib/auth-destination";
import { destinationAfterSignIn, playerSession } from "@/lib/supabase/profile-session";

export default async function CompleteSignIn({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const [session, query] = await Promise.all([playerSession(), searchParams]);
  const next = authDestination(query.next);
  if (!session) redirect(signInUrl(next));
  const target = await destinationAfterSignIn(session.supabase, next);
  if (target.startsWith("/account/setup?") || target.startsWith("/account/security?")) redirect(target + "&arrival=1");
  return <main className="auth-arrival" id="main">
    <h1>Вход выполнен</h1>
    <AuthWorkspaceArrival href={target} />
  </main>;
}
