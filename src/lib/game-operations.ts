export const gameOperations = ["start", "pause", "resume", "finish", "announce"] as const;
export type GameOperation = typeof gameOperations[number];

export const auditCategories = ["all", "teams", "codes", "system"] as const;
export type AuditCategory = typeof auditCategories[number];
export type GameAuditKind = GameOperation | "code_accepted" | "code_bonus" | "code_incorrect" | "code_duplicate"
  | "code_stage_changed" | "code_paused" | "code_ended" | "stage_opened" | "team_finished" | "roster_locked" | "hint_opened"
  | "riddle_solved" | "riddle_incorrect" | "code_riddle_required" | "results_confirmed";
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
  stagePosition: number | null; stageTitle: string | null; stageSeconds: number;
  stageFinds: number; stageRequired: number; errors: number; hints: number; lastActivity: string | null;
  roster: { id: string; nickname: string | null; guest: boolean }[];
};
export type OperatorGame = { id: string; title: string; city: string; startsAt: string; timeZone: string };
export type GameOperationWorkspace = {
  title: string;
  city: string;
  timeZone: string;
  phase: "unavailable" | "waiting" | "active" | "paused" | "expired" | "stopped";
  version: number;
  remainingSeconds: number | null;
  registrationOpen: boolean;
  stageCount: number;
  teams: OperatorTeam[];
  stages: { position: number; title: string }[];
};
