export type StagePoint = { label: string; lat: number; lng: number };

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
  riddle?: string | null;
  point?: StagePoint | null;
};

export type LiveRoom = {
  title: string;
  teamName: string;
  phase: "waiting" | "active" | "paused" | "stopped" | "finished" | "expired" | "disqualified";
  runPhase?: "waiting" | "active" | "paused" | "stopped" | "expired";
  disqualificationReason?: string;
  timeAdjustment?: number;
  incident?: { kind: "incident_unlock" | "incident_skip" | "incident_reinstate"; stage: number | null; reason: string } | null;
  revision: number;
  serverNow: number;
  startsAt: string;
  deadline: string | null;
  remainingSeconds: number;
  announcements: { version: number; message: string; at: string; kind?: "message" | "hint" }[];
  stageCount: number;
  completed: number;
  found: number;
  bonuses: number;
  lastFind: { nickname: string | null; isBonus: boolean } | null;
  contribution: { nickname: string; codes: number; bonuses: number }[] | null;
  stage: LiveStage | null;
};

export type CodeVerdict = "accepted" | "bonus" | "duplicate" | "stage_changed" | "ended"
  | "incorrect" | "format" | "rate_limited" | "waiting" | "forbidden" | "paused" | "riddle_required" | "disqualified";

export type RoomSubmissionReply = { result: CodeVerdict | "point_opened" | "riddle_solved"; room: LiveRoom | null };
