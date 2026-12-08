"use client";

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
  team_finished: { label: "Экипаж на финише", icon: "flag", tone: "accepted" },
  roster_locked: { label: "Состав утверждён", icon: "team", tone: "neutral" },
  hint_opened: { label: "Подсказка открыта", icon: "light", tone: "warning" },
  riddle_solved: { label: "Загадка решена · точка открыта", icon: "pin", tone: "accepted" },
  riddle_incorrect: { label: "Неверная разгадка", icon: "close", tone: "rejected" },
  code_riddle_required: { label: "Код до открытия точки", icon: "code", tone: "warning" },
  results_confirmed: { label: "Итоги утверждены", icon: "rating", tone: "accepted" },
};

function JournalEvent({ entry, clock, team }: { entry: GameAuditEntry; clock: Intl.DateTimeFormat; team?: TeamTone }) {
  const event = events[entry.kind];
  const isHint = entry.noticeKind === "hint";
  const messageLabel = entry.team ? (isHint ? "Подсказка команде" : "Сообщение команде")
    : entry.stage !== null ? "Подсказка по этапу" : isHint ? "Общая подсказка" : event.label;
  const actor = entry.actor ? playerHandle(entry.actor) : null;
  const stage = entry.stage !== null ? `Этап ${entry.stage}` : "";
  const location = entry.location ? [stage, entry.location].filter(Boolean).join(" · ") : stage;
  return <li className="ops-event">
    <time dateTime={entry.at} title={new Date(entry.at).toISOString()}>{clock.format(new Date(entry.at))}</time>
    <div className="ops-event-card" data-tone={event.tone}>
      <Icon name={entry.kind === "announce" && entry.noticeKind === "hint" ? "light" : event.icon} />
      <div>
        {entry.team && <span className="ops-team-badge" data-team-tone={team?.tone}>
          {team && <span>{team.number}</span>}{entry.team}
        </span>}
        <p><strong>{entry.kind === "announce" ? messageLabel : event.label}</strong>{entry.code && <code>{entry.code}</code>}</p>
        {(actor || location) && <small>{[actor, location].filter(Boolean).join(" · ")}</small>}
        {entry.message && <p className="ops-event-message">{entry.message}</p>}
      </div>
    </div>
  </li>;
}

function JournalFeed({ game, timeZone, category, teamId, tones }: {
  game: string; timeZone: string; category: AuditCategory; teamId: string; tones: ReadonlyMap<string, TeamTone>;
}) {
  const [page, setPage] = useState<GameAuditPage | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed" | "denied">("loading");
  const [paging, setPaging] = useState(false);
  const [historyMode, setHistoryMode] = useState(false);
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
  return <>
    {status === "loading" && <p className="ops-empty" role="status">Загружаем журнал…</p>}
    {status === "denied" && <p className="ops-empty" role="alert">Доступ к журналу закрыт.</p>}
    {status === "failed" && <p className="ops-empty" role="status">Не удалось обновить журнал. <button type="button" className="text-button"
      onClick={() => void load()}>Повторить</button></p>}
    {status === "ready" && page?.entries.length === 0 && <p className="ops-empty">По этим фильтрам событий пока нет.</p>}
    {!!page?.entries.length && <ol className="ops-timeline">
      {page.entries.map((entry, index) => {
        const date = day.format(new Date(entry.at));
        const previous = page.entries[index - 1];
        const newDay = !previous || day.format(new Date(previous.at)) !== date;
        return <JournalRow key={entry.id} entry={entry} date={newDay ? date : null}
          clock={clock} team={entry.teamId ? tones.get(entry.teamId) : undefined} />;
      })}
    </ol>}
    {(page?.hasMore || historyMode) && <div className="ops-journal-actions">
      {page?.hasMore && cursor && <button type="button" className="button secondary" disabled={paging}
        onClick={() => void load(cursor)}>{paging ? "Загрузка…" : "Показать ещё"}</button>}
      {historyMode && <button type="button" className="button secondary" disabled={paging}
        onClick={() => void load()}>К последним</button>}
    </div>}
  </>;
}

function JournalRow({ entry, date, clock, team }: Parameters<typeof JournalEvent>[0] & { date: string | null }) {
  return <>
    {date && <li className="ops-event-day">{date}</li>}
    <JournalEvent entry={entry} clock={clock} team={team} />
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
      <label className="ops-select"><Icon name="team" /><span className="visually-hidden">Фильтр по команде</span>
        <select value={teamId} onChange={event => setTeamId(event.target.value)}>
          <option value="">Все команды</option>
          {teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}
        </select><Icon name="chevron" />
      </label>
    </div>
    <JournalFeed key={`${game}-${category}-${teamId}`} game={game} timeZone={timeZone} category={category}
      teamId={teamId} tones={tones} />
  </section>;
}
