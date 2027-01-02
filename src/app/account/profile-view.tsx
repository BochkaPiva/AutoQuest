import Image from "next/image";
import Link from "next/link";
import { BellOff, CalendarDays, Check, ChevronRight, CircleHelp, Medal, Palette, UsersRound } from "lucide-react";
import type { NoticePreferences } from "@/lib/command-notifications";
import { BackLink } from "@/components/back-link";
import { Portrait } from "./portrait";
import { accentStyle, defaultLook } from "@/lib/profile-look";
import { gameCover } from "@/lib/game-covers";
import ui from "./look.module.css";
import { PlayerSection } from "@/components/player-ui";
import { avatarUrl, historyDate, historyOutcomes, type PlayerCardData, type PlayerHistory } from "@/lib/player-card";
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
        <p>{data.name && <>{data.name} · </>}{data.city}</p>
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

function historyXp(item: PlayerHistory) {
  return item.xp ? `+${item.xp} XP` : undefined;
}

function HistoryRows({ history, own }: { history: PlayerHistory[]; own: boolean }) {
  return <ul className={ui.log}>
    {history.map(item => {
      const row = <>
        <Image src={gameCover(item).src} alt="" width={136} height={92} />
        <span className={ui.result}>
          <small>{historyDate(item)}<span aria-hidden="true"> · </span>{historyOutcomes[item.outcome]}</small>
          <strong>{item.title}</strong>
          {item.codes !== undefined && item.riddles !== undefined && <small>Коды {item.codes} · Загадки {item.riddles}</small>}
        </span>
        {historyXp(item) && <b>{historyXp(item)}</b>}
        {own && <ChevronRight aria-hidden="true" />}
      </>;
      return <li key={item.id}>{own
        ? <Link className="player-row" href={`/games/${item.id}/room`}>{row}</Link>
        : <div className="player-row">{row}</div>}</li>;
    })}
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
    {latest ? <HistoryRows history={data.history.slice(0, 2)} own={data.own} />
      : <div className="player-panel"><CalendarDays aria-hidden="true" /><div>
        <strong>Твоя история ещё впереди</strong><p>Здесь появятся сыгранные маршруты и результаты.</p>
      </div></div>}
  </PlayerSection>;
}

export function ProfileHighlights({ data }: { data: PlayerCardData }) {
  const title = data.experience && playerTitle(data.experience.level);
  const crew = data.team;
  if (!title && !data.own && !crew) return null;
  const badge = title && <>
    <Image className={ui.badge} src={title.image} width={60} height={60} unoptimized alt="" />
    <span><small>Титул</small><strong>{title.name}</strong></span>
    {data.own && <ChevronRight aria-hidden="true" />}
  </>;
  const members = crew?.members.filter(person => person.avatarVersion).slice(0, 3) ?? [];
  const group = <>
    <span className={ui.faces} aria-hidden="true">
      {members.length ? members.map(person => <Image key={person.nickname} src={avatarUrl(person)} unoptimized
        width={36} height={36} alt="" />) : crew ? <b>{crew.name.slice(0, 1).toUpperCase()}</b> : <UsersRound />}
    </span>
    <span><small>Экипаж</small><strong>{crew?.name || "Найти команду"}</strong></span>
    {data.own && <ChevronRight aria-hidden="true" />}
  </>;
  return <div className={ui.highlights}>
    {title && (data.own ? <Link href={`/account/arsenal?tab=titles&reward=${title.id}`}>{badge}</Link> : <div>{badge}</div>)}
    {data.own ? <Link href="/team">{group}</Link> : crew && <div>{group}</div>}
  </div>;
}
