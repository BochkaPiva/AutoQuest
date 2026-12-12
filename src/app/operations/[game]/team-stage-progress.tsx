"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { timeOnRoute } from "@/lib/game-results";
import type { OperatorTeamStage } from "@/lib/game-operations";
import { playerHandle } from "@/lib/player-identity";

const status = { waiting: "Впереди", active: "Текущий", done: "Пройден", removed: "Снят" };

export function TeamStageProgress({ game, team, snapshot, canAct }: {
  game: string; team: string; snapshot?: number; canAct: boolean;
}) {
  const [route, setRoute] = useState<OperatorTeamStage[]>();
  const [expanded, setExpanded] = useState<number>();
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
    Promise.all([read(endpoint), expanded === undefined ? [] : read(`${endpoint}&stage=${expanded}`)])
      .then(([next, stage]) => {
        if (request.signal.aborted) return;
        setRoute(next);
        setSelection(stage[0]);
        setFailed(false);
      })
      .catch(() => { if (!request.signal.aborted) setFailed(true); });
    return () => request.abort();
  }, [endpoint, expanded, retries, snapshot]);

  return <section className="ops-stage-progress" aria-label="Прогресс по локациям">
    <h3>Прогресс по локациям</h3>
    {!route && !failed && <p className="ops-empty" role="status">Загружаем маршрут…</p>}
    {failed && <p className="form-note" role="status">
      {route ? "Показаны последние данные. " : "Не удалось загрузить маршрут. "}
      <button type="button" className="text-button" onClick={() => setRetries(value => value + 1)}>Повторить</button>
    </p>}
    {route?.map(stage => {
      const open = expanded === stage.position;
      const current = selection?.position === stage.position ? selection : undefined;
      return <div key={stage.position} className="ops-stage-progress-row">
        <button type="button" aria-expanded={open} aria-controls={`ops-progress-${stage.position}`}
          onClick={() => setExpanded(open ? undefined : stage.position)}>
          <span><strong>{stage.position}. {stage.title}</strong><small>{status[stage.status]}{stage.gate && " · Заглушка времени"}</small></span>
          {!stage.gate && <span>{stage.found}/{stage.required}</span>}<Icon name="forward" />
        </button>
        <div className="ops-stage-progress-detail" id={`ops-progress-${stage.position}`} hidden={!open}>
          {stage.removalReason && <p>Причина снятия. {stage.removalReason}</p>}
          {!stage.gate && <dl className="ops-team-facts">
            <div><dt>Порог сдачи</dt><dd>{stage.originalThreshold ? `${stage.originalThreshold} → ` : ""}{stage.threshold}</dd></div>
            {stage.bonus > 0 && <div><dt>Бонусы</dt><dd>{stage.bonusFound}/{stage.bonus}</dd></div>}
            {stage.credits > 0 && <div><dt>Служебный зачёт</dt><dd>+{stage.credits}</dd></div>}
            {stage.skips > 0 && <div><dt>Сливы</dt><dd>{stage.skips}</dd></div>}
            {stage.surrendered && <div><dt>Завершение</dt><dd>Сдача по таймеру</dd></div>}
            {stage.penalty > 0 && <div><dt>Штраф</dt><dd>+{timeOnRoute(stage.penalty)}</dd></div>}
          </dl>}
          {open && !stage.gate && (current?.codes ? <ul aria-label="Коды локации">
            {current.codes.map(code => <li key={code.value}>
              <strong>{code.value}</strong><small>Класс {code.class}{code.bonus ? " · Бонус" : ""}</small>
              <span>{code.foundAt ? code.foundBy ? playerHandle(code.foundBy) : "Зачтён" : "Не найден"}</span>
            </li>)}
          </ul> : !failed && <p role="status">Загружаем коды…</p>)}
          {canAct && !stage.gate && stage.status !== "removed" && <div className="ops-detail-actions">
            {stage.status === "active" && <Link className="button secondary" href={`?view=incident&team=${team}&stage=${stage.position}`}>Для экипажа</Link>}
            <Link className="button secondary" href={`?view=incident&stage=${stage.position}`}>Для всего маршрута</Link>
          </div>}
        </div>
      </div>;
    })}
  </section>;
}
