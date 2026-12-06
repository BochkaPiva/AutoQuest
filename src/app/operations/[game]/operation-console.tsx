"use client";

import Image from "next/image";
import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import { type GameOperation, type GameOperationWorkspace } from "@/lib/game-operations";
import { playerHandle } from "@/lib/player-identity";
import { operateGame } from "./actions";

const phases: Record<GameOperationWorkspace["phase"], string> = {
  unavailable: "Маршрут недоступен",
  waiting: "Ожидает старта",
  active: "Активна",
  paused: "На паузе",
  expired: "Время вышло",
  stopped: "Завершена",
};

const historyLabels: Record<GameOperation, string> = {
  start: "Старт", pause: "Пауза", resume: "Продолжение", finish: "Завершение", announce: "Общая подсказка",
};

export function OperationConsole({ game, workspace }: { game: string; workspace: GameOperationWorkspace }) {
  const [message, setMessage] = useState("");
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [feedback, submit, pending] = useActionState(async (previous: Parameters<typeof operateGame>[1], form: FormData) => {
    const result = await operateGame(game, previous, form);
    if (result.sent) setMessage("");
    if (!result.error && form.get("action") === "finish") setConfirmFinish(false);
    return result;
  }, {});
  const router = useRouter();
  const { phase, version, teams, stageCount, remainingSeconds, registrationOpen } = workspace;
  const inGame = phase === "active" || phase === "paused";
  const canStart = phase === "waiting" && !registrationOpen && teams.length > 0 && stageCount > 0;
  const time = remainingSeconds === null ? null : `${Math.floor(remainingSeconds / 60)}:${String(remainingSeconds % 60).padStart(2, "0")}`;

  useEffect(() => {
    if (pending || phase === "stopped" || phase === "expired") return;
    const update = () => { if (!document.hidden) router.refresh(); };
    const interval = window.setInterval(update, 5000);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", update);
    };
  }, [router, pending, phase]);

  return (
    <div className="ops-console">
      <header className="ops-summary">
        <Image src="/images/announcement-night.webp" width={76} height={72} alt="" />
        <div><h2>{workspace.title}</h2><p data-phase={phase}>{phases[phase]}</p>
          <span>{workspace.city} · Команд: {teams.length}{inGame && time ? ` · ${time}` : ""}</span></div>
      </header>
      <form className="ops-controls" action={submit} aria-busy={pending}>
        <input type="hidden" name="version" value={version} />
        <button className={`button ${canStart ? "primary" : "secondary"}`} name="action" value="start" disabled={pending || !canStart}>
          <Icon name="play" />Старт
        </button>
        <button className="button secondary" name="action" value={phase === "paused" ? "resume" : "pause"} disabled={pending || !inGame}>
          <Icon name={phase === "paused" ? "play" : "pause"} />{phase === "paused" ? "Продолжить" : "Пауза"}
        </button>
        <button className="button secondary" type="button" disabled={pending || !inGame} onClick={() => setConfirmFinish(!confirmFinish)}
          aria-expanded={confirmFinish} aria-controls="ops-finish">
          <Icon name="stop" />Завершить
        </button>
        {confirmFinish && inGame && (
          <div className="ops-finish" id="ops-finish">
            <p>Остановить приём кодов для всех экипажей? Уже зачтённые коды сохранятся.</p>
            <div>
              <button className="button secondary" type="button" disabled={pending} onClick={() => setConfirmFinish(false)}>Отмена</button>
              <button className="button primary" name="action" value="finish" disabled={pending}>Завершить игру</button>
            </div>
          </div>
        )}
      </form>
      {phase === "waiting" && !canStart && <p className="form-note">{registrationOpen ? "Старт станет доступен после закрытия заявок."
        : !teams.length ? "Для старта нужен утверждённый экипаж." : "Для старта добавьте этапы маршрута."}</p>}
      {feedback.error && <p className="form-note error" role="alert">{feedback.error}</p>}
      {feedback.notice && <p className="form-note success" role="status">{feedback.notice}</p>}
      <details className="ops-section" open>
        <summary><Icon name="team" /><strong>Команды</strong><span>{teams.length}</span><Icon name="chevron" /></summary>
        {teams.length ? <ul>
          {teams.map((team) => <li key={team.id} className="ops-team">
            <div><strong>{team.name}</strong><small>Игроков: {team.players}{team.guests > 0 ? ` · Гостей: ${team.guests}` : ""}</small></div>
            <div><strong>{team.finished ? "Финиш" : `${team.completed}/${stageCount} этапов`}</strong><small>Кодов: {team.finds}</small></div>
          </li>)}
        </ul> : <p className="form-note">Утверждённых составов пока нет.</p>}
      </details>
      {inGame && <details className="ops-section">
        <summary><Icon name="light" /><strong>Общая подсказка</strong><Icon name="chevron" /></summary>
        <form action={submit} className="ops-message" aria-busy={pending}>
          <input type="hidden" name="version" value={version} />
          <label htmlFor="ops-message">Всем экипажам игры</label>
          <textarea id="ops-message" name="message" rows={3} maxLength={500} required className="field"
            value={message} onChange={(event) => setMessage(event.target.value)} />
          <button type="submit" className="button primary" name="action" value="announce" disabled={pending || !message.trim()}>
            <Icon name="telegram" />Отправить подсказку
          </button>
        </form>
      </details>}
      {!!workspace.history.length && <details className="ops-section">
        <summary><Icon name="flag" /><strong>Журнал игры</strong><span>{workspace.history.length}</span><Icon name="chevron" /></summary>
        <ul>{workspace.history.map((entry) => (
          <li key={entry.version} className="ops-event">
            <strong>{historyLabels[entry.action]}</strong>
            <small>{new Intl.DateTimeFormat("ru-RU", { timeZone: workspace.timeZone, hour: "2-digit", minute: "2-digit" })
              .format(new Date(entry.at))} · {entry.actor ? playerHandle(entry.actor) : "Диспетчер"}</small>
            {entry.message && <p>{entry.message}</p>}
          </li>
        ))}</ul>
      </details>}
    </div>
  );
}
