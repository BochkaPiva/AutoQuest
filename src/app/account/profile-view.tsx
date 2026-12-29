import Image from "next/image";
import Link from "next/link";
import { BellOff, CalendarDays, Check, ChevronRight, CircleHelp, MapPin, Medal, Pencil, Trophy, UsersRound } from "lucide-react";
import type { NoticePreferences } from "@/lib/command-notifications";
import { BackLink } from "@/components/back-link";
import { PlayerAvatar } from "@/components/player-card";
import { PlayerRow, PlayerSection } from "@/components/player-ui";
import { historyDate, historyOutcomes, profileBanner, type PlayerCardData, type PlayerHistory } from "@/lib/player-card";
import { playerHandle } from "@/lib/player-identity";
import { earnedMedals, playerTitle } from "@/lib/player-rewards";
import { CopyHandle, OpenProfileSheet } from "./profile-overlays";

export function ProfileTop({ back, title, action }: { back?: string; title?: string; action?: React.ReactNode }) {
  return <header className="dossier-top">
    {back ? <BackLink href={back} />
      : <Link className="dossier-brand" href="/games" aria-label="MADZONE, афиша игр">
        <Image src="/brand/lockup.webp" alt="" width={198} height={25} />
      </Link>}
    {title && <h1>{title}</h1>}
    {action}
  </header>;
}

type ShumProps = { preferences: NoticePreferences | null; available: boolean };

export function ProfileBanner({ data, shum, preview = false, children }: {
  data: PlayerCardData; shum?: ShumProps; preview?: boolean; children?: React.ReactNode;
}) {
  const handle = playerHandle(data.nickname);
  const manage = data.own && !preview && shum;
  const portrait = <OpenProfileSheet label="Аватар игрока" triggerClass="dossier-portrait-button"
    trigger={<PlayerAvatar player={data} size={128} className="dossier-portrait" />}>
    <PlayerAvatar player={data} size={320} className="dossier-large-avatar" />
  </OpenProfileSheet>;
  return <section className={`dossier-hero${manage ? " dossier-hero-own" : ""}`} aria-label="Игровая карточка">
    <Image className="dossier-cover" src={profileBanner} alt="" fill
      sizes={preview ? "680px" : "(min-width: 1370px) 1060px, (min-width: 900px) calc(100vw - 294px), calc(100vw - 40px)"} priority />
    <div className="dossier-identity">
      {manage ? <div className="profile-portrait-tools">
        {portrait}
        <Link className="profile-edit-shortcut" href="/account/edit" aria-label="Изменить профиль" title="Изменить профиль">
          <Pencil aria-hidden="true" />
        </Link>
      </div> : portrait}
      <div className="dossier-person">
        <div className="dossier-handle">
          {preview ? <h2>{handle}</h2> : <>
            <h1 data-long={handle.length > 13}>{handle}</h1>
            <CopyHandle handle={handle} />
          </>}
        </div>
        <p><MapPin aria-hidden="true" />{data.name && <span>{data.name} · </span>}<span>{data.city}</span></p>
      </div>
      {manage && <ProfileShum {...shum} />}
    </div>
    {manage && <div className="player-hero-actions">
      <Link className="player-button player-button-primary profile-rewards-link" href="/account/arsenal">
        <Medal aria-hidden="true" />Награды<ChevronRight aria-hidden="true" />
      </Link>
    </div>}
    {children}
  </section>;
}

function ProfileShum({ preferences, available }: ShumProps) {
  const connected = preferences?.telegramConnected;
  const enabled = Boolean(connected && preferences.telegram && available);
  const unknown = !preferences || !available;
  const status = !preferences ? "Статус уведомлений недоступен" : !available ? "Доставка временно недоступна"
    : !connected ? "Подключить Telegram" : enabled ? "Уведомления включены" : "Включить уведомления";
  const label = `ШУМ · ${status}`;
  const Badge = unknown ? CircleHelp : enabled ? Check : BellOff;
  return <Link id="telegram" className="profile-shum" data-active={enabled}
    href={!unknown && !connected ? "/account/shum" : "/account/notifications#notice-settings"}
    aria-label={label} title={label}>
    <Image src={`/images/shum/${unknown ? "curious" : enabled ? "focused" : "waiting"}.png`}
      alt="" width={72} height={72} loading="eager" />
    <Badge aria-hidden="true" />
  </Link>;
}

function historyDetail(item: PlayerHistory) {
  const date = `${historyOutcomes[item.outcome]} · ${historyDate(item)}`;
  if (item.codes === undefined || item.riddles === undefined) return date;
  return `${date} · Коды ${item.codes} · Загадки ${item.riddles}`;
}

function historyXp(item: PlayerHistory) {
  return item.xp ? `+${item.xp} XP` : undefined;
}

function HistoryRows({ history, own }: { history: PlayerHistory[]; own: boolean }) {
  return <ul className="dossier-history-list">
    {history.map((item) => <li key={item.id}>
      {own ? <Link href={`/games/${item.id}/room`}>
        <span><strong>{item.title}</strong><small>{historyDetail(item)}</small></span>
        <span className="player-row-end">{historyXp(item)}<ChevronRight aria-hidden="true" /></span>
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
      detail={historyDetail(latest)} action={historyXp(latest)} />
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
  const medals = earnedMedals(data.progression);
  const title = data.experience && playerTitle(data.experience.level);
  const badge = title && <>
    <Image src={title.image} width={44} height={44} unoptimized alt="" />
    <strong>{title.name}</strong>
  </>;
  if (!data.own) return title ? <PlayerSection className="player-profile-achievements" title="Титул">
    <div className="profile-title-badge">{badge}</div>
  </PlayerSection> : null;
  return <PlayerSection className="player-profile-achievements" title="Достижения"
    action={<Link className="player-text-action" href="/account/arsenal?tab=medals">Медали<ChevronRight aria-hidden="true" /></Link>}>
    <div className="profile-rewards">
      {title && <Link className="profile-title-badge" href={`/account/arsenal?tab=titles&reward=${title.id}`}>
        {badge}<ChevronRight aria-hidden="true" />
      </Link>}
      {medals.length ? <ul aria-label="Полученные медали">
        {medals.map(item => <li key={item.id}>
          <Link href={`/account/arsenal?tab=medals&reward=${item.id}`} title={item.name} prefetch={false}>
            <Image src={item.image} alt={item.name} width={48} height={48} unoptimized />
          </Link>
        </li>)}
      </ul> : <p>{data.progression ? "Здесь появятся твои первые медали." : "Прогресс пока недоступен."}</p>}
    </div>
  </PlayerSection>;
}
