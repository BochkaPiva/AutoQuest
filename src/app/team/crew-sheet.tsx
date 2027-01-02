import { playerPreviews } from "@/lib/supabase/player-previews";
import { randomUUID } from "node:crypto";
import { SuccessToast } from "@/components/success-toast";
import Image from "next/image";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Icon } from "@/components/icons";
import { PlayerMark } from "@/components/player-mark";
import { PlayerCard } from "@/components/player-card";
import { countLabel } from "@/lib/count-label";
import { playerHandle } from "@/lib/player-identity";
import { teamCovers, teamPictureUrl, type TeamProfile } from "@/lib/team-moderation";
import { gameCover } from "@/lib/game-covers";
import { crewTitle, seasonTitle } from "@/lib/player-rewards";
import { seasonLabel } from "@/lib/game-results";
import { TeamRoleForm } from "./team-forms";
import { TeamGuestInvite } from "./team-guest-invite";
import { TeamManagement } from "./team-dialog";
import { TeamInviteSearch } from "./team-invite-search";
import styles from "./team.module.css";
import { CrewCrest, CrewPanels } from "./crew-panels";
import type { CrewRecord } from "@/lib/crew-rewards";

export type Crew = {
  name: string;
  isCaptain: boolean;
  members: { id: string; nickname: string | null; displayName?: string | null; avatarVersion?: string | null; isCaptain: boolean | null }[];
};

export type CrewDetails = {
  city: string | null;
  upcoming: { id: string; title: string; coverPath?: string | null; startsAt: string; timeZone: string } | null;
  outgoing: { id: string; nickname: string | null }[];
};
export type TeamPlayerWorkspace = {
  members: Record<string, number>;
  games: { id: string; title: string; startsAt: string; city: string; timeZone: string }[];
  invites: { gameId: string; title: string; teamId: string; teamName: string; status: "pending" | "accepted" }[];
};
const xpFormat = new Intl.NumberFormat("ru");

export async function CrewSheet({ supabase, team, details, profile, saved, players, record, visitor = false }: {
  supabase: Parameters<typeof playerPreviews>[0]; record: CrewRecord | null; visitor?: boolean;
  team: Crew; details: CrewDetails | null; profile: TeamProfile | null; saved: boolean; players: TeamPlayerWorkspace | null;
}) {
  const previews = await playerPreviews(supabase, team.members.map(m => m.nickname));
  const upcoming = details?.upcoming;
  const cover = teamCovers.find(item => item.id === profile?.cover) ?? teamCovers[0];
  const title = profile && crewTitle(profile.finishes, profile.title);
  const season = profile?.seasonTitles?.[0];
  const prize = season && seasonTitle(season.place);
  const crown = <Icon name="crown" className="captain-mark" />;
  const deputies = new Set(profile?.deputies);
  const canManage = !visitor && !!(team.isCaptain || profile?.canManage);
  const crewRole = visitor ? null : team.isCaptain ? "Ты капитан" : canManage ? "Ты заместитель" : "Твой экипаж";
  const crest = <span className="crew-crest" aria-hidden="true">{profile?.hasPicture
    ? <Image src={teamPictureUrl(profile.id)} alt="" width={144} height={144} unoptimized />
    : team.name.split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase()}</span>;
  const roster = (
      <>
        <div className="crew-roster">
          <ul aria-label="Участники">
            {team.members.map(({ id, nickname, displayName, avatarVersion, isCaptain }) => (
              <li key={id} data-captain={isCaptain || undefined}>
                {nickname ? <PlayerCard preview={previews[nickname]} player={{ nickname, avatarVersion: avatarVersion ?? null }} badge={isCaptain && crown}
                  role={[displayName, isCaptain ? "Капитан" : deputies.has(id) ? "Заместитель" : null].filter(Boolean).join(" · ")} />
                  : <><PlayerMark nickname={nickname} /><span><strong>{playerHandle(nickname)}{isCaptain && crown}</strong>{isCaptain && <small>Капитан</small>}</span></>}
                {players?.members[id] !== undefined && <span className={styles.memberXp}>
                  {xpFormat.format(players.members[id])} <small>XP</small>
                </span>}
              </li>
            ))}
          </ul>
        </div>
        {canManage && saved && <SuccessToast consume="card" message="Карточка сохранена." />}
      </>
  );
  return (
    <div className={`crew-workspace ${styles.club}`}>
      <div className="crew-hero">
        <Image src={cover.src} alt="" fill sizes="(max-width: 700px) 100vw, (max-width: 1280px) 94vw, 1190px" preload />
        <div className={`crew-cover-heading ${styles.coverHeading}`}>
          <div className={styles.coverCrest}>{record ? <CrewCrest record={record}>{crest}</CrewCrest> : crest}</div>
          <div className={styles.coverText}>
            <h1>{team.name}</h1>
            <p className={styles.location}>{[details?.city, crewRole].filter(Boolean).join(" · ")}</p>
            {title && <Link className={styles.distinction} href={`/account/arsenal?tab=titles&reward=${title.id}`}>
              <Image src={title.image} width={30} height={30} unoptimized alt="" />{title.name}
            </Link>}
            {profile?.motto && <p className={styles.coverMotto}>{profile.motto}</p>}
            {prize && season && <Link className={styles.seasonPrize} href={`/account/arsenal?tab=titles&reward=${prize.id}`}>
              <Image src={prize.image} width={32} height={32} alt="" unoptimized />
              {prize.name} · {season.city} · {seasonLabel(season.startsOn)}
            </Link>}
          </div>
        </div>
      </div>
      {!visitor && <section className={`crew-identity ${styles.tools}`} aria-label="Ваш экипаж">
          {canManage && <TeamManagement teamId={profile?.id} color={profile?.accent} editable={!!profile} invite={<TeamInviteSearch />}
            guest={players ? <TeamGuestInvite games={players.games} /> :
              <p className="form-note" role="alert">Не удалось загрузить список игр. <Link href="/team" replace>Повторить</Link></p>}
            roles={team.isCaptain && profile && team.members.some(member => !member.isCaptain) &&
              <TeamRoleForm id={profile.id} request={randomUUID()} members={team.members.filter(member => !member.isCaptain)
                .map(member => ({ id: member.id, nickname: member.nickname, deputy: deputies.has(member.id) }))} />}
          />}
          {!canManage && <Link className={styles.gamesLink} href="/games">К афише<ChevronRight size={17} /></Link>}
      </section>}
      <section className="crew-section" aria-label="Экипаж">
        {record && profile ? <CrewPanels members={team.members.length} count={countLabel(team.members.length, "участник", "участника", "участников")}
          team={profile.id} record={record} manager={canManage}>
          {roster}
        </CrewPanels> : <>
          <h2>Состав</h2>
          {roster}
          <p className="form-note" role="alert">Статистика недоступна. <Link href="/team" replace>Повторить</Link></p>
        </>}
      </section>
      {(upcoming || (team.isCaptain && (!details || details.outgoing.length > 0))) && <aside className="crew-side">
        {team.isCaptain && (!details || details.outgoing.length > 0) && <>
          <h2>Приглашения <small>{details?.outgoing.length}</small></h2>
          {details?.outgoing.length ? <ul>{details.outgoing.map(invite => <li key={invite.id}>
            <Icon name="team" /><strong>{playerHandle(invite.nickname)}</strong><small>Ожидает</small>
          </li>)}</ul> : <p className="form-note">Приглашения недоступны.</p>}
        </>}
        {upcoming && <Link className={`crew-next ${styles.next}`} href={`/games/${upcoming.id}`}>
          <Image alt="" fill sizes="(max-width: 700px) 100vw, 550px" src={gameCover(upcoming).src} />
          <span><small>Ближайшая игра</small><strong>{upcoming.title}</strong><small>{new Intl.DateTimeFormat("ru", {
            day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: upcoming.timeZone,
          }).format(new Date(upcoming.startsAt))}</small></span><Icon name="forward" />
        </Link>}
      </aside>}
    </div>
  );
}
