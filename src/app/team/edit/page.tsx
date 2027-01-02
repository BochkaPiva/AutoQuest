import { accentStyle } from "@/lib/profile-look";
import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { BackLink } from "@/components/back-link";
import { redirect } from "next/navigation";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { teamPictureUrl, type TeamProfile } from "@/lib/team-moderation";
import { TeamCardForm } from "../team-forms";
import styles from "../team.module.css";

export const metadata: Metadata = { title: "Карточка экипажа" };

export default async function TeamEditPage() {
  const { supabase } = await requirePlayer("/team/edit");
  const [details, profile] = await Promise.all([supabase.rpc("team_workspace"), supabase.rpc("team_profile")]);
  const team = (details.data as { team?: { name: string } } | null)?.team;
  const card = profile.data as TeamProfile | null;
  const failed = details.error || profile.error;
  if (!failed && (!team || !card?.canManage)) redirect("/team");

  return <main className={`crew-frame ${styles.editor}`} id="main" style={accentStyle(card?.accent)}>
    <BackLink href="/team" />
    {failed || !team || !card ? <section className={styles.editorPanel} role="alert">
      <h1>Карточка экипажа</h1>
      <p>Не удалось загрузить карточку экипажа.</p>
      <form action="/team/edit"><button className="button secondary">Повторить загрузку</button></form>
    </section> : <TeamCardForm name={team.name}
          cover={card.cover} title={card.title} finishes={card.finishes} id={card.id} request={randomUUID()} motto={card.motto} initials={team.name.trim().split(/\s+/).slice(0, 2)
          .map(word => word[0]).join("").toUpperCase()} picture={card.hasPicture ? teamPictureUrl(card.id) : undefined} />}
  </main>;
}
