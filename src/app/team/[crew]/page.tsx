import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { accentStyle } from "@/lib/profile-look";
import { isGameId } from "@/lib/game-registration";
import type { TeamProfile } from "@/lib/team-moderation";
import type { CrewRecord } from "@/lib/crew-rewards";
import { CrewSheet } from "../crew-sheet";
import styles from "../team.module.css";

export const metadata = { title: "Экипаж" };
export const dynamic = "force-dynamic";

type PublicCrew = Omit<TeamProfile, "canManage" | "deputies"> & {
  name: string; city: string | null; record: CrewRecord;
  members: { nickname: string | null; avatarVersion: string | null; isCaptain: boolean; deputy: boolean }[];
};

export default async function CrewPage({ params }: { params: Promise<{ crew: string }> }) {
  const { crew } = await params;
  if (!isGameId(crew)) notFound();
  const { supabase } = await requirePlayer(`/team/${crew}`);
  const result = await supabase.rpc("crew_showcase", { team: crew });
  const data = result.data as PublicCrew | null;
  if (!result.error && !data) notFound();
  const members = data?.members.map((m, i) => ({ ...m, id: m.nickname ?? String(i) })) ?? [];
  return <main className={`crew-frame ${styles.workspace}`} id="main" style={accentStyle(data?.accent)}>
    <BackLink href="/games" fromWorkspace="platform" />
    {data ? <CrewSheet supabase={supabase} visitor saved={false} players={null} record={data.record}
      team={{ name: data.name, isCaptain: false, members }}
      details={{ city: data.city, upcoming: null, outgoing: [] }}
      profile={{ ...data, canManage: false, deputies: members.filter(m => m.deputy).map(m => m.id) }} />
      : <form className="games-load-error" action={`/team/${crew}`}>
          <p role="alert">Не удалось загрузить экипаж.</p>
          <button className="button secondary">Повторить</button>
        </form>}
  </main>;
}
