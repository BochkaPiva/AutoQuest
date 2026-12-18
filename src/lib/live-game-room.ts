import type { GameMedia } from "./game-media";
import type { ClockGate } from "./game-builder";

export type CrewClockState = "waiting" | "running" | "held" | "paused" | "finished";

export type StagePoint = {
  label: string; lat: number | null; lng: number | null;
  maps?: { gis: string | null; yandex: string | null };
};
export type StageAction = "complete" | "skip_code" | "surrender";
export type StageCompletionState = {
  channelPending?: boolean;
  threshold: number; found: number; skipped: number; skipRemaining: number; skipPenaltySeconds: number;
  credited?: number; originalThreshold?: number | null;
  surrenderRemaining: number | null; surrenderPenaltySeconds?: number;
};
export type LiveStageHint = { id: string; position: number; remaining: number; text: string | null; media: GameMedia | null };
export type StageActionResult = "ok" | "format" | "request_conflict" | "forbidden" | "unavailable" | "stage_changed"
  | "waiting" | "ended" | "paused" | "disqualified" | "lead_required" | "threshold_required" | "threshold_met"
  | "timer_required" | "skip_limit" | "channel_required";

export type LiveStage = {
  position: number;
  title: string;
  task: string;
  photo: string | null;
  required: number;
  found: number;
  bonusTotal: number;
  bonusFound: number;
  hintAt: string | null;
  hintRemaining: number | null;
  hint: string | null;
  hints?: LiveStageHint[];
  riddle?: string | null;
  clockGate?: ClockGate;
  intro?: string;
  hasIntroMedia?: boolean;
  completion?: StageCompletionState;
  codeClasses?: { class: string; found: number; total: number }[];
  point?: StagePoint | null;
};

export type StoryEntry = Pick<import("./story-builder").StoryItem, "id" | "title" | "text" | "kind" | "source" | "reaction" | "reveal" | "requires"> & {
  stage: number; media?: GameMedia; finder?: string; foundAt: string; usable: boolean; used: boolean;
};

export type LiveRoom = {
  numericCodes?: boolean;
  inventory?: StoryEntry[];
  channel?: import("./second-channel").ChannelState;
  title: string;
  teamName: string;
  waiting?: {
    duration: number; city: string; timeZone: string; coverPath: string | null;
    meeting: string | null; lat: number | null; lng: number | null;
    players: { nickname: string | null; guest: boolean; captain: boolean }[];
  };
  phase: "waiting" | "active" | "paused" | "stopped" | "finished" | "expired" | "disqualified";
  runPhase?: "waiting" | "active" | "paused" | "stopped" | "expired";
  disqualificationReason?: string;
  timeAdjustment?: number;
  stagePenaltySeconds?: number;
  bonusEntryStage?: number;
  telegramNotice?: { enabled: boolean; available: boolean } | null;
  incident?: { kind: "incident_unlock" | "incident_skip" | "incident_reinstate"; stage: number | null; reason: string } | null;
  revision: number;
  serverNow: number;
  startsAt: string;
  deadline: string | null;
  remainingSeconds: number;
  crewClock?: { state: CrewClockState; elapsedSeconds: number };
  announcements: { version: number; message: string; at: string; kind?: "message" | "hint" }[];
  stageCount: number;
  completed: number;
  found: number;
  bonuses: number;
  lastFind: { nickname: string | null; isBonus: boolean } | null;
  contribution: { nickname: string; codes: number; bonuses: number }[] | null;
  stage: LiveStage | null;
};

export type CodeVerdict = "accepted" | "secret" | "bonus" | "duplicate" | "stage_changed" | "ended"
  | "incorrect" | "format" | "rate_limited" | "waiting" | "forbidden" | "paused" | "riddle_required" | "disqualified";

export type RoomSubmissionReply = { result: CodeVerdict | "point_opened" | "riddle_solved" | "gate_passed"; room: LiveRoom | null };
export type StageActionReply = { result: StageActionResult; room: LiveRoom | null };
