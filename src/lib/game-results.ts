export type ResultStanding = { teamId: string; name: string; place: number; elapsedSeconds: number };
export type GameResults = {
  state: "waiting" | "running" | "pending" | "confirmed";
  canOperate: boolean;
  canConfirm: boolean;
  version: number;
  title: string;
  ranked: boolean;
  standings: ResultStanding[];
};

export type SeasonRanking = {
  startsOn: string;
  endsOn: string;
  seasonLabel: string;
  cities: { slug: string; name: string }[];
  standings: { place: number; team: string; points: number; games: number; wins: number }[];
};

export function timeOnRoute(seconds: number) {
  const total = Math.max(0, Math.round(seconds));
  const parts = [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60];
  return parts.map(part => String(part).padStart(2, "0")).join(":");
}

export function previousSeason(startsOn: string) {
  const date = new Date(`${startsOn}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() - 3);
  return date.toISOString().slice(0, 10);
}
