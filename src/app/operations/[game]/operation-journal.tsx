"use client";

import { SelectField } from "@/components/select-field";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { auditCategories, type AuditCategory, type GameAuditEntry, type GameAuditKind, type GameAuditPage, type OperatorTeam } from "@/lib/game-operations";
import { playerHandle } from "@/lib/player-identity";

export type TeamTone = { number: string; tone: number };

const categories: Record<AuditCategory, string> = { all: "Все", teams: "Команды", codes: "Коды", system: "Система" };
const events: Record<GameAuditKind, { label: string; icon: Parameters<typeof Icon>[0]["name"]; tone: string }> = {
  start: { label: "Игра запущена", icon: "play", tone: "neutral" },
  pause: { label: "Игра на паузе", icon: "pause", tone: "warning" },
  resume: { label: "Игра продолжена", icon: "play", tone: "neutral" },
  finish: { label: "Игра завершена", icon: "stop", tone: "neutral" },
  announce: { label: "Сообщение для всех", icon: "message", tone: "neutral" },
  code_accepted: { label: "Зачёт кода", icon: "check", tone: "accepted" },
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

function JournalEvent({ entry, clock, team, selected, select }: {
  entry: GameAuditEntry; clock: Intl.DateTimeFormat; team?: TeamTone; selected: boolean; select: () => void;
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
        {entry.team && <span className="ops-team-badge" data-team-tone={team?.tone}>
          {team && <span>{team.number}</span>}{entry.team}
        </span>}
        <span className="ops-event-name"><strong>{entry.kind === "announce" ? messageLabel : event.label}</strong>{entry.code && <code>{entry.code}</code>}</span>
        {(actor || location) && <small>{[actor, location].filter(Boolean).join(" · ")}</small>}
        {entry.message && <small className="ops-event-message">{entry.message}</small>}
      </span>
    </button>
  </li>;
}

function JournalFeed({ game, timeZone, category, teamId, tones }: {
  game: string; timeZone: string; category: AuditCategory; teamId: string; tones: ReadonlyMap<string, TeamTone>;
}) {
  const [page, setPage] = useState<GameAuditPage | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed" | "denied">("loading");
  const [paging, setPaging] = useState(false);
  const [historyMode, setHistoryMode] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string>();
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
      const response = await fetch(`/api/operations/${game}/journal?${query}`, { signal: controller.signal, cache: "no-store" });
      if (response.status === 401 || response.status === 403) {
        setPage(null);
        setHistoryMode(false);
        setStatus("denied");
        return;
      }
      if (!response.ok) throw new Error("journal");
      const result = await response.json() as GameAuditPage;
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
  }, [category, game, teamId]);

  const syncLive = useEffectEvent(() => {
    if (!document.hidden && !historyMode && status !== "denied") void load();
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
    .some(value => String(value ?? "").toLocaleLowerCase("ru").includes(search.trim().toLocaleLowerCase("ru")))) ?? [];
  const selected = filtered.find(entry => entry.id === selectedId) ?? filtered[0];
  return <>
    <label className="ops-journal-search"><span className="visually-hidden">Поиск по событиям</span>
      <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Команда, этап или код" />
    </label>
    {status === "loading" && <p className="ops-empty" role="status">Загружаем журнал…</p>}
    {status === "denied" && <p className="ops-empty" role="alert">Доступ к журналу закрыт.</p>}
    {status === "failed" && <p className="ops-empty" role="status">Не удалось обновить журнал. <button type="button" className="text-button"
      onClick={() => void load()}>Повторить</button></p>}
    {status === "ready" && page?.entries.length === 0 && <p className="ops-empty">По этим фильтрам событий пока нет.</p>}
    {Boolean(page?.entries.length) && filtered.length === 0 && <p className="ops-empty">Совпадений нет среди загруженных событий.</p>}
    {filtered.length > 0 && <div className="ops-journal-columns"><ol className="ops-timeline">
      {filtered.map((entry, index) => {
        const date = day.format(new Date(entry.at));
        const previous = filtered[index - 1];
        const newDay = !previous || day.format(new Date(previous.at)) !== date;
        return <JournalRow key={entry.id} entry={entry} date={newDay ? date : null}
          clock={clock} team={entry.teamId ? tones.get(entry.teamId) : undefined}
          selected={selected?.id === entry.id} select={() => setSelectedId(entry.id)} />;
      })}
    </ol>
    {selected && <aside className="ops-event-preview" aria-label="Сведения о событии" data-explicit={selectedId === selected.id}>
      <h3>Событие</h3>
      <time dateTime={selected.at}>{clock.format(new Date(selected.at))}</time>
      <strong>{selected.team || "Игра"}</strong>
      <dl>
        {selected.stage !== null && <div><dt>Этап</dt><dd>{selected.stage}{selected.location ? ` · ${selected.location}` : ""}</dd></div>}
        {selected.code && <div><dt>Код</dt><dd>{selected.code}</dd></div>}
        {selected.actor && <div><dt>Игрок</dt><dd>{selected.actor}</dd></div>}
      </dl>
      {selected.message && <p>{selected.message}</p>}
      {selected.teamId && <a className="button secondary" href={`?view=team&team=${selected.teamId}`}>К экипажу</a>}
    </aside>}</div>}
    {(page?.hasMore || historyMode) && <div className="ops-journal-actions">
      {page?.hasMore && cursor && <button type="button" className="button secondary" disabled={paging}
        onClick={() => void load(cursor)}>{paging ? "Загрузка…" : "Показать ещё"}</button>}
      {historyMode && <button type="button" className="button secondary" disabled={paging}
        onClick={() => void load()}>К последним</button>}
    </div>}
  </>;
}

function JournalRow({ entry, date, clock, team, selected, select }: Parameters<typeof JournalEvent>[0] & {
  date: string | null; selected: boolean; select: () => void;
}) {
  return <>
    {date && <li className="ops-event-day">{date}</li>}
    <JournalEvent entry={entry} clock={clock} team={team} selected={selected} select={select} />
  </>;
}

export function OperationJournal({ game, timeZone, teams, tones }: {
  game: string; timeZone: string; teams: OperatorTeam[]; tones: ReadonlyMap<string, TeamTone>;
}) {
  const [category, setCategory] = useState<AuditCategory>("all");
  const [teamId, setTeamId] = useState("");
  return <section className="ops-journal" aria-labelledby="ops-journal-title">
    <h2 id="ops-journal-title">Журнал игры</h2>
    <div className="ops-journal-filters">
      <div className="ops-pills" aria-label="События журнала">
        {auditCategories.map(value => <button key={value} type="button" aria-pressed={category === value}
          onClick={() => setCategory(value)}>{categories[value]}</button>)}
      </div>
      <SelectField className="ops-team-filter" ariaLabel="Фильтр по команде" icon={<Icon name="team" />}
        value={teamId} onValueChange={setTeamId}
        options={[{ value: "", label: "Все команды" }, ...teams.map(team => ({ value: team.id, label: team.name }))]} />
    </div>
    <JournalFeed key={`${game}-${category}-${teamId}`} game={game} timeZone={timeZone} category={category}
      teamId={teamId} tones={tones} />
  </section>;
}
