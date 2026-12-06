import { redirect } from "next/navigation";
import { EntryBack } from "@/components/entry-shell";
import { authDestination, signInUrl } from "@/lib/auth-destination";
import { playerIsReady } from "@/lib/player-identity";
import { readEntryDocuments } from "@/lib/supabase/entry-documents";
import { playerSession } from "@/lib/supabase/profile-session";
import { ProfileSetup } from "./profile-setup";

export const metadata = { title: "Создать игровой профиль" };

export default async function SetupProfile({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const [session, query] = await Promise.all([playerSession(), searchParams]);
  const next = authDestination(query.next);
  if (!session) redirect(signInUrl(next));
  if (!session.error && playerIsReady(session.profile)) redirect(next);
  const { documents, unavailable } = await readEntryDocuments(undefined, session.supabase);
  const welcome = next === "/games" ? "/" : `/?${new URLSearchParams({ next })}`;

  return <main className="entry-surface" id="main">
    <div className="entry-column entry-onboarding">
      {session.error || unavailable ? <>
        <div className="entry-top"><EntryBack href={welcome} label="На приветствие" /></div>
        <div className="entry-step-content"><h1>Профиль пока недоступен</h1>
          <p className="entry-lead" role="alert">Обнови страницу, чтобы повторить загрузку.</p>
        </div>
      </> : <ProfileSetup key={session.userId} next={next} welcome={welcome} profile={session.profile}
        draftKey={`madzone-setup/${session.userId}`} documents={documents} />}
    </div>
  </main>;
}
