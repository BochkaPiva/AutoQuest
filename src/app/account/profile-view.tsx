import Image from "next/image";
import Link from "next/link";
import { BellOff, CalendarDays, Check, ChevronRight, CircleHelp, Medal, Palette, UsersRound } from "lucide-react";
import type { NoticePreferences } from "@/lib/command-notifications";
import { BackLink } from "@/components/back-link";
import { Portrait } from "./portrait";
import { accentStyle, defaultLook } from "@/lib/profile-look";
import { gameCover } from "@/lib/game-covers";
import ui from "./look.module.css";
import { PlayerRow, PlayerSection } from "@/components/player-ui";
import { historyDate, historyOutcomes, type PlayerCardData, type PlayerHistory } from "@/lib/player-card";
import { playerHandle } from "@/lib/player-identity";
import { playerTitle } from "@/lib/player-rewards";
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

export function ProfileBanner({ data, shum, children }: {
  data: PlayerCardData; shum?: ShumProps; children?: React.ReactNode;
}) {
  const handle = playerHandle(data.nickname);
  const look = data.look ?? defaultLook;
  return <section className={ui.hero} data-profile-hero="" aria-label="Игровая карточка" data-backdrop={look.backdrop} style={accentStyle(look.accent)}>
    <Portrait player={{ nickname: data.nickname, avatarVersion: data.avatarVersion }}
      experience={data.experience} pins={look.pins} mode={data.own ? "own" : "public"}
      identity={<>
        <div className={ui.handle}><h1>{handle}</h1><CopyHandle handle={handle} /></div>
        <p>{data.name && <>{data.name} · </>}{data.city}
          {data.team && <> · {data.own ? <Link href="/team">{data.team.name}</Link> : data.team.name}</>}
        </p>
      </>} />
    {shum && <ProfileShum {...shum} />}
    <ProfileStats data={data} />
    {data.own && <div className={ui.buttons}>
      <Link href="/account/arsenal"><Medal aria-hidden="true" />Награды</Link>
      <Link href="/account/arsenal?tab=backgrounds"><Palette aria-hidden="true" />Оформление</Link>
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
  const stats = [{ title: "Игры", value: data.games }, { title: "Победы", value: data.wins }, { title: "Коды", value: data.codes }];
  const format = new Intl.NumberFormat("ru");
  const cells = stats.map(({ title, value }) => <span className="dossier-stat" key={title}>
    <strong>{value === null ? "—" : format.format(value)}</strong><small>{title}</small>
  </span>);
  return <div className="player-profile-stats" aria-label="Статистика игрока">{cells}</div>;
}

export function ProfileHistory({ data }: { data: PlayerCardData }) {
  const latest = data.history[0];
  if (!data.own && !latest) return null;
  const action = latest
    ? data.history.length > 1 && <OpenProfileSheet label="История игр" triggerClass="player-text-action"
      trigger={<>Все<ChevronRight aria-hidden="true" /></>}><HistoryRows history={data.history} own={data.own} /></OpenProfileSheet>
    : <Link className="player-text-action" href="/games">К афише<ChevronRight aria-hidden="true" /></Link>;
  return <PlayerSection title="История игр" action={action} className={latest ? "player-profile-history" : "player-profile-history player-history-empty"}>
    {latest ? <div className={ui.recent}>
      {data.history.slice(0, 2).map(item => <div key={item.id}>
        <Image src={gameCover(item).src} alt="" width={68} height={54} />
        <PlayerRow href={data.own ? `/games/${item.id}/room` : undefined} title={item.title}
          detail={historyDetail(item)} action={historyXp(item)} />
      </div>)}
    </div>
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
  const title = data.experience && playerTitle(data.experience.level);
  const badge = title && <>
    <Image src={title.image} width={44} height={44} unoptimized alt="" />
    <strong>{title.name}</strong>
  </>;
  if (!data.own) return title ? <PlayerSection className="player-profile-achievements" title="Титул">
    <div className="profile-title-badge">{badge}</div>
  </PlayerSection> : null;
  return title && <PlayerSection className="player-profile-achievements" title="Титул">
    <Link className="profile-title-badge" href={`/account/arsenal?tab=titles&reward=${title.id}`}>
      {badge}<ChevronRight aria-hidden="true" />
    </Link>
  </PlayerSection>;
}
