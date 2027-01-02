import Image from "next/image";
import { CalendarPlus, Crown, MapPin, Navigation, UsersRound } from "lucide-react";
import type { ReactNode } from "react";
import { PlayerMark } from "@/components/player-mark";
import { gameCover } from "@/lib/game-covers";
import type { LiveRoom } from "@/lib/live-game-room";
import { playerHandle } from "@/lib/player-identity";
import "./waiting-room.css";

function Countdown({ seconds }: { seconds: number }) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor(seconds / 3600) % 24;
  const minutes = Math.floor(seconds / 60) % 60;
  const units = days ? [[days, "дн."], [hours, "ч"], [minutes, "мин"]]
    : [[hours, "ч"], [minutes, "мин"], [seconds % 60, "сек"]];
  return <div className="start-clock" role="timer" aria-label="До планового старта">
    {units.map(([number, label]) => <span key={label}>
      <strong>{String(number).padStart(2, "0")}</strong> {label}
    </span>)}
  </div>;
}

function saveEvent(game: string, room: LiveRoom) {
  function stamp(value: number) {
    return new Date(value).toISOString().replace(/[-:]|\.\d{3}/g, "");
  }
  function escapeText(text: string) {
    return text.replace(/([\\;,])/g, "\\$1").replace(/\r\n?|\n/g, "\\n");
  }
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//MADZONE//Games//RU", "BEGIN:VEVENT",
    "UID:" + game + "@madzonegame.ru", "DTSTAMP:" + stamp(Date.now()),
    "DTSTART:" + stamp(Date.parse(room.startsAt)),
    "DURATION:PT" + room.waiting!.duration + "M",
    "SUMMARY:" + escapeText(room.title),
    "LOCATION:" + escapeText([room.waiting!.city, room.waiting!.meeting].filter(Boolean).join(", ")),
    "URL:" + location.origin + "/games/" + game + "/room", "END:VEVENT", "END:VCALENDAR", "",
  ];
  const url = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" }));
  const link = document.createElement("a");
  link.download = "madzone.ics";
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export function WaitingRoom({ lineup, room, game, seconds, offline, miniApp, children }: {
  lineup?: ReactNode; room: LiveRoom; game: string; seconds: number; offline: boolean; miniApp: boolean; children: ReactNode;
}) {
  const info = room.waiting;
  const date = new Intl.DateTimeFormat("ru-RU", {
    timeZone: info?.timeZone ?? "UTC", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit",
  }).format(new Date(room.startsAt));
  const map = info && info.lat != null && info.lng != null
    ? "https://2gis.ru/geo/" + info.lng + "," + info.lat
    : info?.meeting ? "https://2gis.ru/search/" + encodeURIComponent(info.city + ", " + info.meeting) : null;
  return <div className="start-room">
    <div>
      <section className="start-scene">
        <Image src={gameCover({ title: room.title, coverPath: info?.coverPath }).src}
          alt="" fill sizes="(max-width: 879px) 100vw, 780px" loading="eager" />
        <div className="start-content">
          <h1>{seconds ? "До старта игры" : "Ждём старта"}</h1>
          {seconds > 0 && <Countdown seconds={seconds} />}
          <div className="start-when">
            <time dateTime={room.startsAt}>{date}</time> · {info?.city ?? "UTC"}
          </div>
          {seconds > 0 && info && !miniApp && <button className="start-calendar" type="button" onClick={() => saveEvent(game, room)}>
            <CalendarPlus size={18} aria-hidden />В календарь
          </button>}
        </div>
      </section>
      <p className="start-sync" role="status">{offline ? "Нет связи. Проверим старт, когда соединение восстановится."
        : "Первое задание появится здесь автоматически, когда начнётся игра."}</p>
    </div>
    <div className="start-sidebar">
      {info?.meeting && <div className="start-place">
        <h2><MapPin size={18} aria-hidden />Место встречи</h2>
        <p>{info.meeting}</p>
        {map && <a target="_blank" rel="noopener noreferrer" href={map}><Navigation size={16} aria-hidden />Открыть в 2ГИС</a>}
      </div>}
      <section className="start-team">
        <h2><UsersRound size={18} aria-hidden />{room.teamName}</h2>
        <ul>{lineup ?? info?.players.map(({ nickname, guest, captain }, i) => <li key={nickname ?? i}>
          <PlayerMark nickname={nickname} /><span>{playerHandle(nickname)}</span>
          {captain && <Crown size={16} role="img" aria-label="Капитан" />}
          {guest && <small>Гость</small>}
        </li>)}</ul>
      </section>
      {children}
    </div>
  </div>;
}
