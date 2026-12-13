"use client";

import { SelectField } from "@/components/select-field";
import Link from "next/link";
import { ArrowRight, RefreshCw, Search } from "lucide-react";

import { useCallback, useEffect, useEffectEvent, useRef, useState, type RefObject } from "react";
import { Icon } from "@/components/icons";
import { auditCategories, type AuditCategory, type GameAuditEntry, type GameAuditKind, type GameAuditPage, type OperatorTeam } from "@/lib/game-operations";
import { playerHandle } from "@/lib/player-identity";
import { DispatchDialog } from "../dispatch-dialog";

const categories: Record<AuditCategory, string> = { all: "Все", teams: "Команды", codes: "Коды", system: "Система" };
const events: Record<GameAuditKind, { label: string; icon: Parameters<typeof Icon>[0]["name"]; tone: string }> = {
  start: { label: "Игра запущена", icon: "play", tone: "neutral" },
  pause: { label: "Игра на паузе", icon: "pause", tone: "warning" },
  resume: { label: "Игра продолжена", icon: "play", tone: "neutral" },
  finish: { label: "Игра завершена", icon: "stop", tone: "neutral" },
  announce: { label: "Сообщение для всех", icon: "message", tone: "neutral" },
  code_accepted: { label: "Код принят", icon: "code", tone: "accepted" },
  code_bonus: { label: "Бонусный код", icon: "flag", tone: "accepted" },
  code_incorrect: { label: "Неверный код", icon: "close", tone: "rejected" },
  code_duplicate: { label: "Повтор кода", icon: "code", tone: "warning" },
  code_stage_changed: { label: "Код после смены этапа", icon: "activity", tone: "warning" },
  code_paused: { label: "Код на паузе", icon: "pause", tone: "warning" },
  code_ended: { label: "Код после завершения", icon: "stop", tone: "warning" },
  stage_opened: { label: "Этап открыт", icon: "pin", tone: "neutral" },
  stage_complete: { label: "Экипаж сдал локацию", icon: "check", tone: "accepted" },
  stage_skip_code: { label: "Слит код", icon: "clock", tone: "warning" },
  stage_surrender: { label: "Экипаж сдался по таймеру", icon: "forward", tone: "warning" },
  team_finished: { label: "Экипаж на финише", icon: "flag", tone: "accepted" },
  roster_locked: { label: "Состав утверждён", icon: "team", tone: "neutral" },
  hint_opened: { label: "Подсказка открыта", icon: "light", tone: "warning" },
  sequenced_hint_opened: { label: "Подсказка открыта", icon: "light", tone: "warning" },
  riddle_solved: { label: "Загадка решена · точка открыта", icon: "pin", tone: "accepted" },
  riddle_incorrect: { label: "Неверная разгадка", icon: "close", tone: "rejected" },
  code_riddle_required: { label: "Код до открытия точки", icon: "code", tone: "warning" },
  results_confirmed: { label: "Итоги утверждены", icon: "rating", tone: "accepted" },
  results_reopened: { label: "Итоги открыты для пересмотра", icon: "list", tone: "warning" },
  incident_unlock: { label: "Диспетчер открыл точку", icon: "pin", tone: "warning" },
  incident_skip: { label: "Этап снят", icon: "forward", tone: "warning" },
  incident_credit: { label: "Ручной зачёт", icon: "check", tone: "accepted" },
  incident_progress_credit: { label: "Служебный зачёт", icon: "check", tone: "accepted" },
  incident_threshold: { label: "Порог снижен", icon: "flag", tone: "warning" },
  incident_time: { label: "Время скорректировано", icon: "clock", tone: "warning" },
  incident_disqualify: { label: "Команда дисквалифицирована", icon: "close", tone: "rejected" },
  incident_reinstate: { label: "Команда возвращена", icon: "team", tone: "accepted" },
};

export function auditEventLabel(kind: GameAuditKind) {
  return events[kind]?.label ?? "Событие игры";
}

function JournalEvent({ entry, clock, selected, select }: {
  entry: GameAuditEntry; clock: Intl.DateTimeFormat; selected: boolean; select: () => void;
}) {
  const event = events[entry.kind];
  const isHint = entry.noticeKind === "hint";
  const messageLabel = entry.team ? (isHint ? "Подсказка команде" : "Сообщение команде")
    : entry.stage !== null ? "Подсказка по этапу" : isHint ? "Общая подсказка" : event.label;
  const actor = entry.actor ? playerHandle(entry.actor) : null;
  const stage = entry.stage !== null ? `Этап ${entry.stage}` : "";
  const location = entry.location ? [stage, entry.location].filter(Boolean).join(" · ") : stage;
  return <li className="ops-event">
    <time dateTime={entry.at} title={new Date(entry.at).toISOString()}>{clock.format(new Date(entry.at))}</time>
    <button className="ops-event-card" type="button" aria-pressed={selected} onClick={select} data-tone={event.tone}>
      <Icon name={entry.kind === "announce" && entry.noticeKind === "hint" ? "light" : event.icon} />
      <span>
        <span className="ops-event-name"><strong>{entry.kind === "announce" ? messageLabel : event.label}</strong></span>
        <small>{[entry.team, location, entry.code, actor, entry.message].filter(Boolean).join(" · ")}</small>
      </span>
    </button>
  </li>;
}

type FeedStatus = "loading" | "ready" | "failed" | "denied";

function JournalFeed({ game, timeZone, category, teamId, connected, search, status, setStatus, historyMode, setHistoryMode, controls }: {
  game: string; timeZone: string; category: AuditCategory; teamId: string; connected: boolean;
  search: string; status: FeedStatus; setStatus: (status: FeedStatus) => void; historyMode: boolean;
  setHistoryMode: (history: boolean) => void; controls: RefObject<HTMLDivElement | null>;
}) {
  const [page, setPage] = useState<GameAuditPage | null>(null);
  const [paging, setPaging] = useState(false);
  const [selectedId, setSelectedId] = useState<string>();
  const [dialog, setDialog] = useState<GameAuditEntry>();
  const request = useRef<AbortController | null>(null);

  const load = useCallback(async (cursor?: GameAuditEntry) => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    if (cursor) setPaging(true);
    const query = new URLSearchParams({ category });
    if (teamId) query.set("team", teamId);
    if (cursor) {
      query.set("beforeAt", cursor.at);
      query.set("beforeId", cursor.id);
    }
    try {
      const response = await fetch(`/api/operations/${game}/journal?${query}`, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]), cache: "no-store",
      });
      if (controller.signal.aborted) return;
      if (response.status === 401 || response.status === 403) {
        setPage(null);
        setHistoryMode(false);
        setStatus("denied");
        return;
      }
      if (!response.ok) throw new Error("journal");
      const result = await response.json() as GameAuditPage;
      if (controller.signal.aborted) return;
      setHistoryMode(Boolean(cursor));
      setPage(previous => cursor && previous ? { ...result, entries: [...previous.entries, ...result.entries] } : result);
      setStatus("ready");
    } catch {
      if (!controller.signal.aborted) setStatus("failed");
    } finally {
      if (request.current === controller) {
        request.current = null;
        if (cursor && !controller.signal.aborted) setPaging(false);
      }
    }
  }, [category, game, teamId, setHistoryMode, setStatus]);

  const syncLive = useEffectEvent(() => {
    if (!connected || document.hidden || historyMode || status === "denied") return;
    if (status === "ready" && (controls.current?.getBoundingClientRect().bottom ?? 0) < 0) {
      setHistoryMode(true);
      return;
    }
    void load();
  });
  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    function sync() { syncLive(); }
    const interval = window.setInterval(sync, 5000);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", sync);
      request.current?.abort();
      request.current = null;
    };
  }, [load]);

  const clock = new Intl.DateTimeFormat("ru-RU", { timeZone, hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const day = new Intl.DateTimeFormat("ru-RU", { timeZone, day: "numeric", month: "long", year: "numeric" });
  const cursor = page?.entries.at(-1);
  const filtered = page?.entries.filter(entry => [entry.team, entry.actor, entry.stage, entry.code, entry.location, entry.message]
    .concat(auditEventLabel(entry.kind)).some(value => String(value ?? "").toLocaleLowerCase("ru").includes(search.trim().toLocaleLowerCase("ru")))) ?? [];
  const selected = filtered.find(entry => entry.id === selectedId) ?? filtered[0];
  function showRecent() {
    void load();
    controls.current?.scrollIntoView({ behavior: "instant", block: "nearest" });
  }
  return <>
    {search.trim() && <p className="dispatch-journal-limit">Поиск по загруженным событиям</p>}
    {status === "loading" && <p className="ops-empty" role="status">Загружаем журнал…</p>}
    {status === "denied" && <p className="ops-empty" role="alert">Доступ к журналу закрыт.</p>}
    {status === "failed" && <p className="ops-empty" role="status">Не удалось обновить журнал. <button type="button" className="text-button"
      onClick={() => void load()}>Повторить</button></p>}
    {status === "ready" && page?.entries.length === 0 && <p className="ops-empty">По этим фильтрам событий пока нет.</p>}
    {Boolean(page?.entries.length) && filtered.length === 0 && <p className="ops-empty">Совпадений нет среди загруженных событий.</p>}
    {filtered.length > 0 && <><ol className="ops-timeline">
      {filtered.map((entry, index) => {
        const date = day.format(new Date(entry.at));
        const previous = filtered[index - 1];
        const newDay = !previous || day.format(new Date(previous.at)) !== date;
        return <JournalRow key={entry.id} entry={entry} date={newDay ? date : null}
          clock={clock} selected={selected?.id === entry.id} select={() => {
            setSelectedId(entry.id);
            if (window.matchMedia("(max-width: 899px)").matches) setDialog(entry);
          }} />;
      })}
    </ol>
    {selected && <aside className="ops-event-preview" aria-label="Сведения о событии">
      <h3>Событие</h3>
      <EventDetails entry={selected} clock={clock} day={day} />
    </aside>}</>}
    {dialog && status !== "denied" && <DispatchDialog title="Событие" close={() => setDialog(undefined)}>
      <EventDetails entry={dialog} clock={clock} day={day} />
      <button className="button secondary" type="button" onClick={() => setDialog(undefined)}>Закрыть</button>
    </DispatchDialog>}
    {(page?.hasMore || historyMode) && <div className="ops-journal-actions">
      {page?.hasMore && cursor && <button type="button" className="button secondary" disabled={paging}
        onClick={() => void load(cursor)}>{paging ? "Загрузка…" : "Показать ещё"}</button>}
      {historyMode && <button type="button" className="button secondary" disabled={paging || !connected}
        onClick={showRecent}>К последним</button>}
    </div>}
  </>;
}

function EventDetails({ entry, clock, day }: { entry: GameAuditEntry; clock: Intl.DateTimeFormat; day: Intl.DateTimeFormat }) {
  const date = new Date(entry.at);
  return <div className="dispatch-event-details">
    <time className="dispatch-eyebrow" dateTime={entry.at}>{day.format(date)} · {clock.format(date)}</time>
    <h3>{entry.kind === "announce" && entry.noticeKind === "hint" ? "Подсказка отправлена" : auditEventLabel(entry.kind)}</h3>
    <p>{[entry.team, entry.location, entry.code, entry.actor && playerHandle(entry.actor)].filter(Boolean).join(" · ")}</p>
    {entry.message && <p>{entry.message}</p>}
    {entry.teamId && <Link className="button secondary dispatch-outline" href={`?view=team&team=${entry.teamId}`}><ArrowRight size={17} />К экипажу</Link>}
  </div>;
}

function JournalRow({ entry, date, clock, selected, select }: Parameters<typeof JournalEvent>[0] & {
  date: string | null;
}) {
  return <>
    {date && <li className="ops-event-day">{date}</li>}
    <JournalEvent entry={entry} clock={clock} selected={selected} select={select} />
  </>;
}

export function OperationJournal({ game, timeZone, teams, connected }: {
  game: string; timeZone: string; teams: OperatorTeam[]; connected: boolean;
}) {
  const [category, setCategory] = useState<AuditCategory>("all");
  const [teamId, setTeamId] = useState("");
  const [search, setSearch] = useState("");
  const [historyMode, setHistoryMode] = useState(false);
  const [status, setStatus] = useState<FeedStatus>("loading");
  const controls = useRef<HTMLDivElement>(null);
  const live = connected && !historyMode && status === "ready";
  const liveLabel = !connected ? "Нет связи" : historyMode ? "Просмотр истории" : status === "failed" ? "Ошибка обновления"
    : status === "denied" ? "Доступ закрыт" : status === "loading" ? "Загрузка…" : "В реальном времени";
  function resetFeed() {
    setStatus("loading");
    setHistoryMode(false);
  }
  return <section className="ops-journal" aria-labelledby="ops-journal-title">
    <div className="dispatch-journal-controls" ref={controls}>
      <header className="dispatch-journal-header"><h2 id="ops-journal-title">Журнал событий</h2>
        <span data-live={live}><RefreshCw size={13} />{liveLabel}</span></header>
      <div className="ops-pills" aria-label="События журнала">
        {auditCategories.map(value => <button key={value} type="button" aria-pressed={category === value} onClick={() => {
          if (value !== category) { resetFeed(); setCategory(value); }
        }}>{categories[value]}</button>)}
      </div>
      <div className="dispatch-journal-search">
        <label className="dispatch-search"><Search size={17} /><span className="visually-hidden">Поиск по событиям</span>
          <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Команда, этап или код" />
        </label>
        <SelectField className="ops-team-filter" ariaLabel="Фильтр по команде" value={teamId} onValueChange={value => {
          if (value !== teamId) { resetFeed(); setTeamId(value); }
        }} options={[{ value: "", label: "Все команды" }, ...teams.map(team => ({ value: team.id, label: team.name }))]} />
      </div>
    </div>
    <JournalFeed key={`${game}-${category}-${teamId}`} game={game} timeZone={timeZone} category={category}
      teamId={teamId} connected={connected} search={search} status={status} setStatus={setStatus}
      historyMode={historyMode} setHistoryMode={setHistoryMode} controls={controls} />
  </section>;
}
