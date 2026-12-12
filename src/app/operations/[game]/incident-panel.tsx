"use client";

import { useDialogMotion } from "@/components/use-dialog-motion";

import { SelectField } from "@/components/select-field";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import type { GameIncident, GameOperationWorkspace, OperatorTeam } from "@/lib/game-operations";
import { playerHandle } from "@/lib/player-identity";
import { resolveIncident } from "./actions";

const incidentActions = {
  unlock: { label: "Открыть точку", icon: "pin", detail: "Экипаж получит точку и перейдёт к кодам." },
  skip: { label: "Снять этап", icon: "forward", detail: "Экипаж перейдёт дальше. Уже найденные коды сохранятся." },
  credit: { label: "Зачесть код", icon: "check", detail: "Код и личный зачёт появятся у выбранного игрока." },
  progress_credit: { label: "Добавить зачёт в порог", icon: "check", detail: "Количество пойдёт в порог сдачи экипажа. Личный вклад и XP сохранятся." },
  threshold: { label: "Снизить порог", icon: "flag", detail: "Новый порог действует для экипажей, которые ещё проходят этот этап или подойдут к нему позже." },
  time: { label: "Скорректировать время", icon: "clock", detail: "Поправка изменит время в итогах." },
  disqualify: { label: "Дисквалифицировать", icon: "close", detail: "Команда перестанет сдавать коды и выпадет из зачёта." },
  reinstate: { label: "Вернуть команду", icon: "team", detail: "Команда продолжит с сохранённого прогресса." },
} as const;

function IncidentForm({ game, team, workspace, incident, cancel, connected, selectedStage }: {
  game: string; workspace: GameOperationWorkspace; team?: OperatorTeam; incident: GameIncident; cancel: () => void; connected: boolean;
  selectedStage?: string;
}) {
  const relief = incident === "threshold" || incident === "progress_credit";
  const withStage = incident === "unlock" || incident === "skip" || incident === "credit" || relief;
  const [stage, setStage] = useState(team?.stagePosition?.toString() ?? selectedStage ?? "");
  const [expectedVersion, setExpectedVersion] = useState(workspace.version);
  const [reason, setReason] = useState("");
  const [code, setCode] = useState("");
  const [player, setPlayer] = useState("");
  const [minutes, setMinutes] = useState(String((team?.timeAdjustment ?? 0) / 60));
  const [value, setValue] = useState("");
  const request = useRef<string | null>(null);
  const [feedback, submit, pending] = useActionState(async (_: Awaited<ReturnType<typeof resolveIncident>>, form: FormData) => {
    try {
      request.current ??= crypto.randomUUID();
      return await resolveIncident(game, request.current, form);
    } catch {
      return { error: "Нет подтверждения действия. Проверьте журнал или повторите эту же отправку после восстановления связи." };
    }
  }, {});
  const action = incidentActions[incident];
  const stageTitle = workspace.stages.find(item => item.position === Number(stage))?.title;
  const target = team?.name ?? "Все экипажи";
  const completed = Boolean(feedback.sent);
  const dialog = useRef<HTMLDialogElement>(null);
  useDialogMotion(dialog);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="ops-incident-review" aria-labelledby="incident-action-title" data-swipe-sheet="" aria-busy={pending}
    onClose={cancel}
    onCancel={event => { event.preventDefault(); if (!pending) cancel(); }}>
    <div className="sheet-grip" data-sheet-grip="" aria-hidden="true" />
    <div className="ops-incident-target">
      <Icon name={action.icon} />
      <div><small>Вмешательство{stage ? ` · этап ${stage}` : ""}</small>
        <h3 id="incident-action-title">{action.label}</h3><span>{target}{withStage && stageTitle ? ` · ${stageTitle}` : ""}</span></div>
    </div>
    {feedback.notice && <p className="form-note success" role="status">{feedback.notice}</p>}
    {completed ? <button className="button secondary" type="button" onClick={cancel}>Готово</button> :
      <form className="ops-incident-form" action={submit} aria-busy={pending} onChange={() => { request.current = null; }}>
        <input type="hidden" name="incident" value={incident} />
        <input type="hidden" name="version" value={expectedVersion} />
        {team && <input type="hidden" name="team" value={team.id} />}
        {withStage && (team ? <input type="hidden" name="stage" value={stage} /> :
          <SelectField label="Этап" name="stage" disabled={pending} value={stage} required onValueChange={setStage}
            options={[{ value: "", label: "Выберите этап" },
              ...workspace.stages.filter(item => !workspace.removedStages?.includes(item.position) && !workspace.clockGates?.[item.position])
                .map(item => ({ value: String(item.position), label: `${item.position}. ${item.title}` })),
            ]} />)}
        <div className="ops-incident-scope"><small>Охват</small><strong>{team ? 1 : workspace.teams.length}</strong><span> экипажей из {workspace.teams.length}</span></div>
        <p className="ops-incident-effect">{!team && incident === "skip" ? "Этап исчезнет из маршрута и для команд, которые до него ещё не дошли."
          : !team && incident === "unlock" ? "Если команда ещё не на этом этапе, точка откроется при переходе к нему." : action.detail}</p>
        {incident === "credit" && <>
          <SelectField label="Игрок" name="player" disabled={pending} value={player} required onValueChange={setPlayer}
            options={[{ value: "", label: "Выберите игрока" },
              ...(team?.roster ?? []).map(member => ({ value: member.id, label: playerHandle(member.nickname) })),
            ]} />
          <label>Код<input name="code" className="field" maxLength={5} pattern="[A-Za-z0-9]{5}" spellCheck={false}
            autoCapitalize="characters" autoComplete="off" value={code} readOnly={pending} required
            onChange={event => setCode(event.target.value.toUpperCase())} /></label>
        </>}
        {incident === "time" && <label>Поправка, минуты<input name="minutes" className="field" type="number" step={1} min={-1440}
          max={1440} required value={minutes} readOnly={pending} onChange={event => setMinutes(event.target.value)} />
          <small>Минус уменьшит время, плюс добавит. Ноль снимет поправку.</small>
        </label>}
        {relief && <label>{incident === "threshold" ? "Новый порог" : "Сколько кодов зачесть"}
          <input name="relief" className="field" type="number" min={1} max={100} step={1} required readOnly={pending}
            value={value} onChange={event => setValue(event.target.value)} />
        </label>}
        <label>Причина (обязательно)<textarea name="reason" className="field" maxLength={400} rows={3}
          required readOnly={pending} value={reason} onChange={event => setReason(event.target.value)} /></label>
        {feedback.error && <p className="form-note error" role="alert">{feedback.error}</p>}
        {feedback.stale && <button className="button secondary" type="button" disabled={pending} onClick={() => {
          setExpectedVersion(workspace.version);
          if (team) setStage(team.stagePosition?.toString() ?? "");
          request.current = null;
        }}>Взять текущий этап и состояние</button>}
        <div className="ops-incident-buttons">
          <button className="button secondary" type="button" disabled={pending} onClick={cancel}>Отмена</button>
          <button className="button primary" disabled={!connected || pending || !reason.trim() || (withStage && !stage) || (relief && !value)}
            data-danger={incident === "disqualify" || incident === "skip"}>
            {pending ? "Подтверждаем…" : action.label}
          </button>
        </div>
      </form>}
  </dialog>;
}

export function IncidentPanel({ game, workspace, team, connected, selectedStage }: {
  game: string; workspace: GameOperationWorkspace; team?: OperatorTeam; connected: boolean; selectedStage?: string;
}) {
  const [incident, setIncident] = useState<GameIncident | null>(null);
  const routeLive = workspace.phase === "active" || workspace.phase === "paused";
  const canAdvance = routeLive && (!team || (!team.finished && !team.disqualified && team.stagePosition != null
    && !workspace.clockGates?.[team.stagePosition]));
  const requestedStage = workspace.stages.find(stage => String(stage.position) === selectedStage
    && !workspace.clockGates?.[stage.position] && !workspace.removedStages?.includes(stage.position));
  const actions: GameIncident[] = [];
  if (canAdvance) {
    if (!team || team.pointLocked) actions.push("unlock");
    actions.push("skip");
    if (!team) actions.push("threshold");
    if (team && !team.pointLocked) actions.push("progress_credit", "credit");
  }
  if (team && workspace.phase !== "waiting" && workspace.phase !== "unavailable") {
    if (!team.disqualified) actions.push("time");
    actions.push(team.disqualified ? "reinstate" : "disqualify");
  }
  return <section className="ops-detail ops-incidents" aria-labelledby="ops-incident-heading">
    <Link href={team ? `?view=team&team=${team.id}` : "?"} className="ops-panel-back">
      <Icon name="back" />{team ? team.name : "Команды"}
    </Link>
    <h2 id="ops-incident-heading">{team ? "Действия с командой" : "Действия с маршрутом"}</h2>
    {workspace.resultsConfirmed ? <p className="ops-empty">Протокол утверждён.</p>
      : actions.length > 0 ? <div className="ops-incident-options">
        {actions.map(item => <button className="button secondary" type="button" key={item} onClick={() => setIncident(item)}>
          <Icon name={incidentActions[item].icon} />{incidentActions[item].label}<Icon name="forward" />
        </button>)}
      </div> : <p className="ops-empty">Действия с маршрутом доступны после старта.</p>}
    {incident && !workspace.resultsConfirmed && <IncidentForm key={incident} game={game} workspace={workspace} team={team}
      incident={incident} connected={connected} selectedStage={requestedStage?.position.toString()} cancel={() => setIncident(null)} />}
  </section>;
}
