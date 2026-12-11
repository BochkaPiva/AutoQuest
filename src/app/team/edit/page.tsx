import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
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

  return <main className={`crew-frame ${styles.editor}`} id="main">
    <Link href="/team" className={styles.editorBack}><ArrowLeft aria-hidden="true" />Команда</Link>
    {failed || !team || !card ? <section className={styles.editorPanel} role="alert">
      <h1>Карточка экипажа</h1>
      <p>Не удалось загрузить карточку экипажа.</p>
      <a className="button secondary" href="/team/edit">Повторить загрузку</a>
    </section> : <>
      <div className={styles.editorCover}>
        <Image src="/images/crew-night.webp" alt="" fill sizes="(max-width: 720px) 100vw, 680px" />
        <div><h1>Карточка экипажа</h1><p>{team.name}</p></div>
      </div>
      <section className={styles.editorPanel} aria-label="Редактирование карточки">
        <TeamCardForm id={card.id} request={randomUUID()} motto={card.motto} initials={team.name.trim().split(/\s+/).slice(0, 2)
          .map(word => word[0]).join("").toUpperCase()} picture={card.hasPicture ? teamPictureUrl(card.id) : undefined} />
      </section>
    </>}
  </main>;
}
