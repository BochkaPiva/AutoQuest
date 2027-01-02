import { playerPreviews } from "@/lib/supabase/player-previews";
import type { PlayerPreviews } from "@/lib/player-card";
import type { RosterWorkspace } from "@/lib/game-registration";
import Link from "next/link";
import Image from "next/image";
import { ChevronDown, ArrowUpRight } from "lucide-react";
import { countLabel } from "@/lib/count-label";
import { crewLevel, displayAwards, type CrewSummary } from "@/lib/crew-rewards";
import { teamPictureUrl } from "@/lib/team-moderation";
import { PlayerCard } from "@/components/player-card";
import type { Json } from "@/lib/supabase/database.types";
import ui from "./registered-crews.module.css";

type Entry = {
  id: string; name: string; hasPicture: boolean; record: CrewSummary;
  starters: { nickname: string | null; avatarVersion: string | null; guest: boolean }[];
};

export function gamePreviews(supabase: Parameters<typeof playerPreviews>[0], data: Json | null,
  roster?: RosterWorkspace["captainRoster"]) {
  const crews = data as Entry[] | null;
  const candidates = roster ? roster.lockedAt ? roster.lineup : [...roster.members, ...roster.guests] : [];
  return playerPreviews(supabase, [...candidates, ...crews?.flatMap(team => team.starters) ?? []].map(p => p.nickname));
}

export function RegisteredCrews({ data, retry, previews }: { data: Json | null; retry: string; previews: PlayerPreviews }) {
  const crews = data as Entry[] | null;
  return <section className={ui.list} aria-labelledby="registered-crews">
    <h2 id="registered-crews">Команды на игре{crews && <small>{crews.length}</small>}</h2>
    {!crews ? <p role="alert">Не удалось загрузить составы. <a href={retry}>Повторить</a></p> :
      !crews.length ? <p>Пока нет подтверждённых составов.</p> :
      crews.map(({ id, name, starters, hasPicture, record }) =>
        <details key={id} className={ui.crew}>
          <summary>
            <span className={ui.mark} aria-hidden="true">{hasPicture ?
              <Image src={teamPictureUrl(id)} alt="" width={42} height={42} unoptimized /> :
              name.split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase()}</span>
            <span className={ui.name}><strong>{name}</strong>
              <small>Ур. {crewLevel(record).level} · {countLabel(starters.length, "игрок", "игрока", "игроков")}</small>
            </span>
            <span className={ui.pins}>{displayAwards(record).map(m => <Image key={m.id}
              src={m.image} width={34} height={34} unoptimized alt={m.name} title={m.name + " · " + m.material} />)}</span>
            <ChevronDown size={17} aria-hidden="true" />
          </summary>
          <div className={ui.detail}>
            <ul aria-label={`Стартовый состав «${name}»`}>
              {starters.map(({ nickname, avatarVersion, guest }, index) => <li key={nickname ?? index}>
                {nickname ? <PlayerCard preview={previews[nickname]} player={{ nickname, avatarVersion }} role={guest ? "Гость" : null} /> : "Игрок"}
              </li>)}
            </ul>
            <Link href={`/team/${id}`}>Профиль команды<ArrowUpRight size={17} aria-hidden="true" /></Link>
          </div>
        </details>)}
  </section>;
}
