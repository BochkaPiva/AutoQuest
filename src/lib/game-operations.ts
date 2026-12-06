export const gameOperations = ["start", "pause", "resume", "finish", "announce"] as const;
export type GameOperation = typeof gameOperations[number];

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
  teams: { id: string; name: string; players: number; guests: number; completed: number; finished: boolean; finds: number }[];
  history: { version: number; actor: string | null; action: GameOperation; message: string | null; at: string }[];
};
