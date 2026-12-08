import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, CalendarDays, ChevronRight, MapPin, Pencil, Settings, Shirt, Trophy, UsersRound } from "lucide-react";
import { PlayerAvatar } from "@/components/player-card";
import { PlayerExperience } from "@/components/player-experience";
import { PlayerMark } from "@/components/player-mark";
import { historyDate, historyOutcomes, profileBanner, type PlayerCardData, type PlayerHistory } from "@/lib/player-card";
import { playerHandle } from "@/lib/player-identity";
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

export function ProfileBanner({ data, manage = false, preview = false }: { data: PlayerCardData; manage?: boolean; preview?: boolean }) {
  const handle = playerHandle(data.nickname);
  return <section className={`dossier-hero${manage ? " dossier-hero-own" : ""}`} aria-label="Игровая карточка">
    <Image className="dossier-cover" src={profileBanner} alt="" fill sizes="(max-width: 700px) 100vw, 680px" priority />
    <div className="dossier-identity">
      <OpenProfileSheet label="Аватар игрока" labelHidden triggerClass="dossier-portrait-button"
        trigger={<PlayerAvatar player={data} size={128} className="dossier-portrait" />}>
        <PlayerAvatar player={data} size={320} className="dossier-large-avatar" />
      </OpenProfileSheet>
      <div className="dossier-person">
        <div className="dossier-handle">
          {preview ? <h2>{handle}</h2> : <h1>{handle}</h1>}
          {manage && <CopyHandle handle={handle} />}
        </div>
        <p><MapPin aria-hidden="true" />{data.name && <span>{data.name} · </span>}<span>{data.city}</span></p>
      </div>
      {!manage && !preview && <PlayerExperience experience={data.experience} />}
    </div>
  </section>;
}

export function ProfileActions() {
  return <div className="dossier-actions">
    <Link href="/account/edit"><Pencil aria-hidden="true" /><span>Редактировать профиль</span></Link>
    <Link href="/account/arsenal"><Shirt aria-hidden="true" /><span>Кастомизация</span><ChevronRight aria-hidden="true" /></Link>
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
  return <OpenProfileSheet label="Статистика игрока" triggerClass="dossier-stats" trigger={cells}>
    <div className="dossier-detail-stats">{cells}</div>
    {data.wins === null && <p className="form-note">Победы появятся после утверждения итогов.</p>}
    <h3>Последние игры</h3>
    {data.history.length ? <HistoryRows history={data.history} own={data.own} /> : <p className="form-note">Завершённых игр пока нет.</p>}
  </OpenProfileSheet>;
}

export function ProfileSections({ data }: { data: PlayerCardData }) {
  const last = data.history[0];
  const teamLabel = <><span className="dossier-team-mark"><UsersRound aria-hidden="true" /></span>
    <span className="dossier-tile-text"><small>Команда</small><strong>{data.team?.name ?? "Без команды"}</strong></span>
    {data.team && <span className="dossier-team-portraits" aria-hidden="true">
      {data.team.members.map((member) => member.avatarVersion
        ? <PlayerAvatar player={member} size={30} key={member.nickname} />
        : <PlayerMark nickname={member.nickname} key={member.nickname} />)}
    </span>}</>;

  return <>
    <section className="dossier-section" aria-labelledby="dossier-medals">
      <h2 id="dossier-medals">Достижения</h2>
      <div className="dossier-medal dossier-tile">
        <span className="dossier-feature-icon"><Trophy aria-hidden="true" /></span>
        <div><strong>Пока без достижений</strong><p>Достижения появятся после игр.</p></div>
      </div>
    </section>
    {data.own ? <Link href="/team" className="dossier-tile">{teamLabel}<ChevronRight aria-hidden="true" /></Link>
      : <div className="dossier-tile">{teamLabel}</div>}
    {last ? <section className="dossier-section" aria-labelledby="dossier-history-title">
      <h2 id="dossier-history-title">История</h2>
      {data.own ? <Link className="dossier-tile dossier-last" href={`/games/${last.id}/room`}>
        <Image src="/images/announcement-night.webp" fill sizes="(max-width: 700px) 100vw, 680px" alt="" />
        <span className="dossier-tile-text"><small>Последняя игра</small><strong>{last.title}</strong>
          <small>{historyOutcomes[last.outcome]} · {historyDate(last)}</small></span><ChevronRight aria-hidden="true" />
      </Link> : <HistoryRows history={[last]} own={false} />}
      {data.history.length > 1 && <OpenProfileSheet label="История игр" triggerClass="text-button"
        trigger="Вся история"><HistoryRows history={data.history} own={data.own} /></OpenProfileSheet>}
    </section> : data.own && <section className="dossier-section" aria-labelledby="dossier-history-title">
      <h2 id="dossier-history-title">История</h2>
      <div className="dossier-history-empty">
        <span className="dossier-feature-icon"><CalendarDays aria-hidden="true" /></span>
        <div><strong>Здесь появятся твои игры</strong><p>Выбери ближайшую игру в афише.</p></div>
        <Link href="/games" className="button secondary">К афише<ChevronRight aria-hidden="true" /></Link>
      </div>
    </section>}
  </>;
}

export function ProfileSettingsLink() {
  return <Link href="/account/settings" className="profile-icon dossier-settings-link" aria-label="Настройки аккаунта"><Settings /></Link>;
}
