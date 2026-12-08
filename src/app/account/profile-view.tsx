import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ChevronRight, MapPin, Pencil, Settings, UsersRound } from "lucide-react";
import { PlayerAvatar } from "@/components/player-card";
import { PlayerExperience } from "@/components/player-experience";
import { PlayerMark } from "@/components/player-mark";
import { historyDate, historyOutcomes, profileBanner, type PlayerCardData, type PlayerHistory } from "@/lib/player-card";
import { playerHandle } from "@/lib/player-identity";
import { CopyHandle, OpenProfileSheet, ProfileStatsArrow } from "./profile-overlays";

export function ProfileTop({ back, title, action }: { back?: string; title?: string; action?: React.ReactNode }) {
  return <header className="dossier-top">
    {back ? <Link className="profile-icon" href={back} aria-label="Назад"><ArrowLeft /></Link>
      : <Link className="dossier-brand" href="/" aria-label="На главную MADZONE">
        <Image src="/brand/lockup.webp" alt="" width={198} height={25} />
      </Link>}
    {title && <h1>{title}</h1>}
    {action}
  </header>;
}

export function ProfileBanner({ data, manage = false, preview = false }: { data: PlayerCardData; manage?: boolean; preview?: boolean }) {
  const handle = playerHandle(data.nickname);
  return <section className="dossier-hero" aria-label="Игровая карточка">
    <Image className="dossier-cover" src={profileBanner} alt="" fill sizes="(max-width: 700px) 100vw, 680px" priority />
    <div className="dossier-identity">
      <OpenProfileSheet label="Аватар игрока" labelHidden triggerClass="dossier-portrait-button"
        trigger={<PlayerAvatar player={data} size={128} className="dossier-portrait" />}>
        <PlayerAvatar player={data} size={320} className="dossier-large-avatar" />
      </OpenProfileSheet>
      <div className="dossier-person">
        {preview ? <h2>{handle}</h2> : <h1>{handle}</h1>}
        <p><MapPin aria-hidden="true" />{data.name && <span>{data.name} · </span>}<span>{data.city}</span></p>
        {manage && <Link className="dossier-customize" href="/account/arsenal">Кастомизация <ChevronRight aria-hidden="true" /></Link>}
      </div>
      {manage && <div className="dossier-person-tools">
        <Link className="profile-icon" href="/account/edit" aria-label="Редактировать профиль"><Pencil /></Link>
        <CopyHandle handle={handle} />
      </div>}
      {!preview && <PlayerExperience experience={data.experience} />}
    </div>
  </section>;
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
  return <OpenProfileSheet label="Статистика игрока" triggerClass="dossier-stats" trigger={<>{cells}<ProfileStatsArrow /></>}>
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
      <p className="dossier-empty">Пока без медалей</p>
    </section>
    {data.own ? <Link href="/team" className="dossier-tile">{teamLabel}<ChevronRight aria-hidden="true" /></Link>
      : <div className="dossier-tile">{teamLabel}</div>}
    {last ? <section className="dossier-section" aria-label="История игр">
      {data.own ? <Link className="dossier-tile dossier-last" href={`/games/${last.id}/room`}>
        <Image src="/images/announcement-night.webp" fill sizes="(max-width: 700px) 100vw, 680px" alt="" />
        <span className="dossier-tile-text"><small>Последняя игра</small><strong>{last.title}</strong>
          <small>{historyOutcomes[last.outcome]} · {historyDate(last)}</small></span><ChevronRight aria-hidden="true" />
      </Link> : <HistoryRows history={[last]} own={false} />}
      {data.history.length > 1 && <OpenProfileSheet label="История игр" triggerClass="text-button"
        trigger="Вся история"><HistoryRows history={data.history} own={data.own} /></OpenProfileSheet>}
    </section> : data.own && <section className="dossier-section" aria-label="История игр">
      <p className="dossier-empty">Твоя история ещё впереди <Link href="/games">К афише</Link></p>
    </section>}
  </>;
}

export function ProfileSettingsLink() {
  return <Link href="/account/settings" className="profile-icon dossier-settings-link" aria-label="Настройки аккаунта"><Settings /></Link>;
}
