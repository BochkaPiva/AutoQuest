import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, CalendarDays, ChevronRight, MapPin, Pencil, Trophy, UsersRound } from "lucide-react";
import { PlayerAvatar } from "@/components/player-card";
import { PlayerRow, PlayerSection } from "@/components/player-ui";
import { historyDate, historyOutcomes, profileBanner, type PlayerCardData, type PlayerHistory } from "@/lib/player-card";
import { playerHandle } from "@/lib/player-identity";
import { playerMedals, playerTitle } from "@/lib/player-rewards";
import { CopyHandle, OpenProfileSheet } from "./profile-overlays";

export function ProfileTop({ back, title, action }: { back?: string; title?: string; action?: React.ReactNode }) {
  return <header className="dossier-top">
    {back ? <Link className="profile-icon" href={back} aria-label="Назад"><ArrowLeft /></Link>
      : <Link className="dossier-brand" href="/games" aria-label="MADZONE, афиша игр">
        <Image src="/brand/lockup.webp" alt="" width={198} height={25} />
      </Link>}
    {title && <h1>{title}</h1>}
    {action}
  </header>;
}

export function ProfileBanner({ data, manage = false, preview = false, children }: {
  data: PlayerCardData; manage?: boolean; preview?: boolean; children?: React.ReactNode;
}) {
  const handle = playerHandle(data.nickname);
  return <section className={`dossier-hero${manage ? " dossier-hero-own" : ""}`} aria-label="Игровая карточка">
    <Image className="dossier-cover" src={profileBanner} alt="" fill
      sizes={preview ? "680px" : "(min-width: 1370px) 1060px, (min-width: 900px) calc(100vw - 294px), calc(100vw - 40px)"} priority />
    <div className="dossier-identity">
      <OpenProfileSheet label="Аватар игрока" triggerClass="dossier-portrait-button"
        trigger={<PlayerAvatar player={data} size={128} className="dossier-portrait" />}>
        <PlayerAvatar player={data} size={320} className="dossier-large-avatar" />
      </OpenProfileSheet>
      <div className="dossier-person">
        <div className="dossier-handle">
          {preview ? <h2>{handle}</h2> : <h1>{handle}</h1>}
          {!preview && <CopyHandle handle={handle} />}
        </div>
        <p><MapPin aria-hidden="true" />{data.name && <span>{data.name} · </span>}<span>{data.city}</span></p>
      </div>
    </div>
    {children}
  </section>;
}

export function ProfileActions() {
  return <div className="player-hero-actions">
    <Link className="player-button player-button-secondary" href="/account/edit"><Pencil aria-hidden="true" />Изменить профиль</Link>
    <Link className="player-button player-button-primary" href="/account/arsenal">Арсенал<ChevronRight aria-hidden="true" /></Link>
  </div>;
}

function HistoryRows({ history, own }: { history: PlayerHistory[]; own: boolean }) {
  return <ul className="dossier-history-list">
    {history.map((item) => <li key={item.id}>
      {own ? <Link href={`/games/${item.id}/room`}>
        <span><strong>{item.title}</strong><small>{historyOutcomes[item.outcome]} · {historyDate(item)}</small></span><ChevronRight aria-hidden="true" />
      </Link> : <span><strong>{item.title}</strong><small>{historyOutcomes[item.outcome]} · {historyDate(item)}</small></span>}
    </li>)}
  </ul>;
}

export function ProfileStats({ data }: { data: PlayerCardData }) {
  const stats = [{ title: "Игр", value: data.games }, { title: "Побед", value: data.wins }, { title: "Кодов", value: data.codes }];
  const format = new Intl.NumberFormat("ru");
  const cells = stats.map(({ title, value }) => <span className="dossier-stat" key={title}>
    <strong>{value === null ? "—" : format.format(value)}</strong><small>{title}</small>
  </span>);
  return <div className="player-profile-stats" aria-label="Статистика игрока">{cells}</div>;
}

export function ProfileProgress({ experience }: { experience: PlayerCardData["experience"] }) {
  if (!experience) return null;
  const { level, xp, levelStartXp, nextLevelXp } = experience;
  return <div className="player-profile-progress">
    <span className="player-profile-level"><strong>{String(level).padStart(2, "0")}</strong><small>Уровень</small></span>
    {xp !== undefined && nextLevelXp === null && <div className="player-profile-xp">
      <div><span>Максимальный уровень</span><span>{xp} XP</span></div>
    </div>}
    {xp !== undefined && nextLevelXp !== null && <div className="player-profile-xp">
      <div><span>До уровня {level + 1}</span><span>{xp} / {nextLevelXp} XP</span></div>
      <progress value={xp - levelStartXp} max={nextLevelXp - levelStartXp} aria-label="Опыт до следующего уровня" />
    </div>}
  </div>;
}

export function ProfileHistory({ data }: { data: PlayerCardData }) {
  const latest = data.history[0];
  if (!data.own && !latest) return null;
  const action = latest
    ? data.history.length > 1 && <OpenProfileSheet label="История игр" triggerClass="player-text-action"
      trigger={<>Все<ChevronRight aria-hidden="true" /></>}><HistoryRows history={data.history} own={data.own} /></OpenProfileSheet>
    : <Link className="player-text-action" href="/games">К афише<ChevronRight aria-hidden="true" /></Link>;
  return <PlayerSection title="История игр" action={action} className={latest ? "player-profile-history" : "player-profile-history player-history-empty"}>
    {latest ? <PlayerRow href={data.own ? `/games/${latest.id}/room` : undefined} icon={Trophy} title={latest.title}
      detail={`${historyOutcomes[latest.outcome]} · ${historyDate(latest)}`} />
      : <div className="player-panel"><CalendarDays aria-hidden="true" /><div>
        <strong>Твоя история ещё впереди</strong><p>Здесь появятся сыгранные маршруты и результаты.</p>
      </div></div>}
  </PlayerSection>;
}

export function ProfileCrew({ data }: { data: PlayerCardData }) {
  const count = data.team?.members.length ?? 0;
  const detail = !data.team ? "Найди свой экипаж" : count === 1 ? "1 участник"
    : count === 2 ? "2 участника" : "Участники экипажа";
  return <PlayerSection className="player-profile-crew" title="Экипаж" action={data.own && <Link className="player-text-action" href="/team">
    Открыть<ChevronRight aria-hidden="true" />
  </Link>}>
    <PlayerRow href={data.own ? "/team" : undefined} title={data.team?.name ?? "Без команды"}
      icon={UsersRound} detail={data.own ? detail : data.team ? data.city : undefined} />
  </PlayerSection>;
}

export function ProfileAchievements({ data }: { data: PlayerCardData }) {
  const progression = data.progression;
  const medals = progression ? playerMedals.filter(medal => progression[medal.metric] >= medal.goal).length : 0;
  const title = data.experience && playerTitle(data.experience.level);
  if (!data.own) return title ? <PlayerSection className="player-profile-achievements" title="Титул">
    <PlayerRow icon={Trophy} title={title.name} detail={`Уровень ${title.level}`} />
  </PlayerSection> : null;
  return <PlayerSection className="player-profile-achievements" title="Достижения">
    <PlayerRow href="/account/arsenal?tab=medals" icon={Trophy} title={`Медали · ${medals} из ${playerMedals.length}`}
      detail={title ? `Титул «${title.name}»` : "За коды, загадки, финиши и победы"} />
  </PlayerSection>;
}
