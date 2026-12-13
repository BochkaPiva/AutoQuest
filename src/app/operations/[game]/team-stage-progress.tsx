"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { timeOnRoute } from "@/lib/game-results";
import type { OperatorTeamStage } from "@/lib/game-operations";
import { playerHandle } from "@/lib/player-identity";
import { auditEventLabel } from "./operation-journal";

const status = { waiting: "Впереди", active: "Текущий", done: "Пройден", removed: "Снят" };

export function TeamStageProgress({ game, team, snapshot, canAct, activeStage, completed, total, timeZone }: {
  game: string; team: string; snapshot?: number; canAct: boolean; activeStage: number | null;
  completed: number; total: number; timeZone: string;
}) {
  const [route, setRoute] = useState<OperatorTeamStage[]>();
  const [choice, setChoice] = useState<number | null>();
  const expanded = choice === undefined ? activeStage : choice;
  const [selection, setSelection] = useState<OperatorTeamStage>();
  const [failed, setFailed] = useState(false);
  const [retries, setRetries] = useState(0);
  const endpoint = `/api/operations/${game}?team=${team}`;

  useEffect(() => {
    const request = new AbortController();
    const options = { cache: "no-store" as const, signal: AbortSignal.any([request.signal, AbortSignal.timeout(6000)]) };
    async function read(url: string) {
      const response = await fetch(url, options);
      if (!request.signal.aborted && (response.status === 401 || response.status === 403)) {
        setRoute(undefined);
        setSelection(undefined);
      }
      if (!response.ok) throw new Error("stage progress unavailable");
      return await response.json() as OperatorTeamStage[];
    }
    Promise.all([read(endpoint), expanded === null ? [] : read(`${endpoint}&stage=${expanded}`)])
      .then(([next, stage]) => {
        if (request.signal.aborted) return;
        setRoute(next);
        setSelection(stage[0]);
        setFailed(false);
      })
      .catch(() => { if (!request.signal.aborted) setFailed(true); });
    return () => request.abort();
  }, [endpoint, expanded, retries, snapshot]);

  const clock = new Intl.DateTimeFormat("ru-RU", { timeZone, hour: "2-digit", minute: "2-digit", second: "2-digit" });
  return <section className="ops-stage-progress" aria-label="Прогресс по локациям">
    <header><h3>Прогресс по локациям</h3><span>{completed}/{total}</span></header>
    {!route && !failed && <p className="ops-empty" role="status">Загружаем маршрут…</p>}
    {failed && <p className="form-note" role="status">
      {route ? "Показаны последние данные. " : "Не удалось загрузить маршрут. "}
      <button type="button" className="text-button" onClick={() => setRetries(value => value + 1)}>Повторить</button>
    </p>}
    {route?.length === 0 && <p className="ops-empty">Данные о прохождении недоступны.</p>}
    <ol className="dispatch-route-progress">{route?.map((stage, index) => {
      const open = expanded === stage.position;
      const current = selection?.position === stage.position ? selection : undefined;
      return <li key={stage.position} className="ops-stage-progress-row" data-status={stage.status}>
        <span className="dispatch-route-node" aria-hidden="true">{stage.status === "done" ? <Icon name="check" />
          : stage.status === "removed" ? "−" : String(index + 1).padStart(2, "0")}</span>
        <button type="button" aria-expanded={open} aria-controls={`ops-progress-${stage.position}`}
          onClick={() => setChoice(open ? null : stage.position)}>
          <span><strong>{stage.title}</strong><small>{stage.gate ? "Заглушка времени" : status[stage.status]}</small></span>
          {!stage.gate && <span>{stage.status === "done" ? "Сдан" : stage.status === "active" ? `${stage.found}/${stage.required}` : "—"}</span>}<Icon name="forward" />
        </button>
        {open && <div className="ops-stage-progress-detail" id={`ops-progress-${stage.position}`}>
          {stage.removalReason && <p>Причина снятия. {stage.removalReason}</p>}
          {current?.timeline?.length ? <div className="dispatch-stage-history">
            <p>Хронология · местное время</p>
            <ol>{current.timeline.map(event => <li key={event.id} data-latest={event.mark === "last_code"}>
              <time dateTime={event.at}>{clock.format(new Date(event.at))}</time>
              <div><strong>{event.mark === "first_code" ? "Первый код принят" : event.mark === "last_code" ? "Последний код принят" : auditEventLabel(event.kind)}</strong>
                {(event.actor || event.code || event.message) && <small>{[event.code, event.actor && playerHandle(event.actor), event.message].filter(Boolean).join(" · ")}</small>}</div>
            </li>)}</ol>
          </div> : current && <p className="ops-empty">Записей по этому этапу пока нет.</p>}
          {!stage.gate && <dl className="ops-team-facts">
            <div><dt>Порог сдачи</dt><dd>{stage.originalThreshold ? `${stage.originalThreshold} → ` : ""}{stage.threshold}
              {stage.status === "active" && ` · зачтено ${Math.min(stage.threshold, stage.found + stage.credits + stage.skips)}`}</dd></div>
            {stage.bonus > 0 && <div><dt>Бонусы</dt><dd>{stage.bonusFound}/{stage.bonus}</dd></div>}
            {stage.credits > 0 && <div><dt>Служебный зачёт</dt><dd>+{stage.credits}</dd></div>}
            {stage.skips > 0 && <div><dt>Сливы</dt><dd>{stage.skips}</dd></div>}
            {stage.surrendered && <div><dt>Завершение</dt><dd>Сдача по таймеру</dd></div>}
            {stage.penalty > 0 && <div><dt>Штраф</dt><dd>+{timeOnRoute(stage.penalty)}</dd></div>}
          </dl>}
          {!stage.gate && <details className="dispatch-code-list"><summary><Icon name="code" />Коды · {stage.found}/{stage.required}</summary>
            {current?.codes ? <ul aria-label="Коды локации">
            {current.codes.map(code => <li key={code.value}>
              <strong>{code.value}</strong><small>Класс {code.class}{code.bonus ? " · Бонус" : ""}</small>
              <span>{code.foundAt ? code.foundBy ? playerHandle(code.foundBy) : "Зачтён" : "Не найден"}</span>
            </li>)}
            </ul> : !failed && <p role="status">Загружаем коды…</p>}
          </details>}
          {canAct && !stage.gate && stage.status !== "removed" && <div className="ops-detail-actions">
            {stage.status === "active" && <Link className="button secondary" href={`?view=incident&team=${team}&stage=${stage.position}`}>Для экипажа</Link>}
            <Link className="button secondary" href={`?view=incident&stage=${stage.position}&fromTeam=${team}`}>Для всего маршрута</Link>
          </div>}
        </div>}
      </li>;
    })}</ol>
  </section>;
}
