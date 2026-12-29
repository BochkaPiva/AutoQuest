import type { BuilderWorkspace } from "./game-builder";
import type { ClockGate } from "./game-builder";

export function canOpenDispatch(games: unknown, builder: BuilderWorkspace | null) {
  return (Array.isArray(games) && games.length > 0) ||
    (builder?.cities.some(city => !city.requiresMfa) ?? false);
}

export const gameOperations = ["start", "pause", "resume", "finish", "announce"] as const;
export type GameOperation = typeof gameOperations[number];
export const gameIncidents = ["unlock", "skip", "credit", "progress_credit", "threshold", "time", "disqualify", "reinstate"] as const;
export type GameIncident = typeof gameIncidents[number];

export const auditCategories = ["all", "teams", "codes", "system"] as const;
export type AuditCategory = typeof auditCategories[number];
export type GameAuditKind = GameOperation | "code_accepted" | "code_bonus" | "code_incorrect" | "code_duplicate"
  | "code_stage_changed" | "code_paused" | "code_ended" | "stage_opened" | "team_finished" | "roster_locked" | "hint_opened"
  | "riddle_solved" | "riddle_incorrect" | "code_riddle_required" | "results_confirmed" | "results_reopened"
  | "stage_complete" | "stage_skip_code" | "stage_surrender" | "sequenced_hint_opened" | `incident_${GameIncident}`;
export type GameAuditEntry = {
  id: string;
  at: string;
  kind: GameAuditKind;
  teamId: string | null;
  team: string | null;
  actor: string | null;
  stage: number | null;
  location: string | null;
  code: string | null;
  message: string | null;
  noticeKind: "message" | "hint" | null;
};
export type GameAuditPage = { entries: GameAuditEntry[]; hasMore: boolean };
export type OperatorTeam = {
  id: string; name: string; players: number; guests: number; completed: number; finished: boolean; finds: number;
  channelProgress?: { occupied: number; total: number; individual: boolean; answered: number; solved: boolean; required: boolean };
  storyCount?: number;
  stagePosition: number | null; stageTitle: string | null; stageSeconds: number;
  stageFinds: number; stageRequired: number; errors: number; hints: number; lastActivity: string | null;
  stageThreshold?: number | null;
  stageSkips?: number;
  stageCredits?: number;
  stagePenaltySeconds?: number;
  surrenderPenaltySeconds?: number;
  surrenderedStages?: number;
  roster: { id: string; nickname: string | null; guest: boolean }[];
  disqualified?: boolean;
  disqualificationReason?: string | null;
  timeAdjustment?: number;
  pointLocked?: boolean;
};
export const operationPhases = {
  unavailable: "Маршрут недоступен", waiting: "Ожидает старта", active: "Игра активна",
  paused: "На паузе", expired: "Время вышло", stopped: "Игра завершена",
} as const;

export function operationDate(startsAt: string, timeZone: string) {
  const date = new Date(startsAt);
  const day = new Intl.DateTimeFormat("ru-RU", { timeZone, day: "numeric", month: "long" }).format(date);
  const time = new Intl.DateTimeFormat("ru-RU", { timeZone, hour: "2-digit", minute: "2-digit" }).format(date);
  return `${day} · ${time}`;
}

export type OperatorGame = {
  id: string; title: string; city: string; startsAt: string; timeZone: string;
  phase?: GameOperationWorkspace["phase"]; crewCount?: number; coverPath?: string | null;
  startOnly?: boolean;
};
export type TelegramDeliveryStatus = {
  version: number; message: string; sent: number; pending: number; unavailable: number; failed: number; uncertain: number;
};
export type GameOperationWorkspace = {
  title: string;
  city: string;
  timeZone: string;
  phase: keyof typeof operationPhases;
  startsAt?: string;
  routeReady?: boolean;
  crewNumbers?: Record<string, number>;
  version: number;
  snapshotAt?: number;
  remainingSeconds: number | null;
  registrationOpen: boolean;
  adminStart?: boolean;
  startOnly?: boolean;
  crewCount?: number;
  playerCount?: number;
  stageCount: number;
  teams: OperatorTeam[];
  stages: { position: number; title: string; riddle?: boolean; threshold?: number }[];
  resultsConfirmed?: boolean;
  removedStages?: number[];
  clockGates?: Record<number, ClockGate>;
};

export type OperatorTeamStage = {
  position: number; title: string; gate: ClockGate | null;
  status: "waiting" | "active" | "done" | "removed"; removalReason: string | null;
  required: number; found: number; bonus: number; bonusFound: number; threshold: number; originalThreshold: number | null;
  credits: number; skips: number; penalty: number; surrendered: boolean;
  codes: { value: string; class: string; bonus: boolean; foundBy: string | null; foundAt: string | null }[] | null;
  timeline?: (Pick<GameAuditEntry, "id" | "at" | "kind" | "actor" | "code" | "message"> & {
    mark: "first_code" | "last_code" | null;
  })[] | null;
};
