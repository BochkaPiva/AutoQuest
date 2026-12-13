import { Check } from "lucide-react";
import type { GameOperationWorkspace, OperatorTeam } from "@/lib/game-operations";

export function reachedStage(team: OperatorTeam, workspace: GameOperationWorkspace) {
  return workspace.phase !== "waiting" && !team.finished ? team.stagePosition : null;
}

export function RouteStepper({ team, workspace }: { team: OperatorTeam; workspace: GameOperationWorkspace }) {
  const current = reachedStage(team, workspace);
  return <ol className="dispatch-stepper" aria-label={`Пройденные этапы команды «${team.name}»: ${team.completed} из ${workspace.stageCount}`}>
    {workspace.stages.map((stage, index) => {
      const active = stage.position === current;
      const removed = workspace.removedStages?.includes(stage.position);
      const done = !removed && (team.finished || (current !== null && stage.position < current) || index < team.completed);
      const gate = Boolean(workspace.clockGates?.[stage.position]);
      const riddle = stage.riddle || (active && team.pointLocked);
      const state = removed ? "removed" : done ? "done" : active ? "current" : "waiting";
      const progress = team.stageRequired > 0 && active && !team.pointLocked
        ? Math.min(100, 100 * team.stageFinds / team.stageRequired) : 0;
      const hasAnswer = done || (active && !team.pointLocked);
      return <li key={stage.position} data-stage={state} data-gate={gate}
        aria-current={active ? "step" : undefined} title={stage.title}>
        <span className="dispatch-step-number">{String(index + 1).padStart(2, "0")}</span>
        <span className="dispatch-step-track" aria-hidden="true">
          {!gate && riddle && <span className="dispatch-step-riddle" data-solved={hasAnswer}>{hasAnswer ? <Check /> : "?"}</span>}
          <span className="dispatch-step-codes"><span style={{ width: `${done ? 100 : progress}%` }} /></span>
        </span>
      </li>;
    })}
  </ol>;
}
