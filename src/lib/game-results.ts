export type ResultStanding = {
  teamId: string; name: string; place: number; elapsedSeconds: number;
  skippedCodes?: number; surrenderedStages?: number; stagePenaltySeconds?: number; surrenderPenaltySeconds?: number;
  timeAdjustment?: number;
};
export type ResultContribution = {
  teamId: string; team: string; startedAt: string; timeZone: string;
  members: { id: string; nickname: string | null; codes: number; bonuses: number }[];
  riddles: { stage: number; title: string | null; nickname: string | null }[];
  decisions: { kind: string; stage: number | null; reason: string | null }[];
};
export type GameResults = {
  state: "waiting" | "running" | "pending" | "confirmed";
  canOperate: boolean;
  canConfirm: boolean;
  version: number;
  title: string;
  ranked: boolean;
  reviewOpen?: boolean;
  standings: ResultStanding[];
  onRoute?: { teamId: string; name: string; place?: number; completed: number; found: number }[];
  ownTeamId?: string | null;
  stageCount?: number;
  paused?: boolean;
  disqualified?: { name: string; reason: string | null }[];
};

type SeasonScope = {
  startsOn: string;
  endsOn: string;
  seasons?: string[];
  cities: { slug: string; name: string }[];
  total?: number;
};

export type SeasonRanking = SeasonScope & {
  seasonLabel: string;
  own?: { teamId: string; team: string; place: number; points: number } | null;
  standings: {
    place: number; team: string; points: number; games: number; wins: number;
    teamId?: string; hasPicture?: boolean; motto?: string | null;
  }[];
};

export type PlayerStanding = {
  nickname: string; avatarVersion: string | null; place: number; points: number; codes: number; riddles: number;
};

export type PlayerSeasonRanking = SeasonScope & {
  own: PlayerStanding | null;
  standings: PlayerStanding[];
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

export function seasonLabel(startsOn: string) {
  const [year, month] = startsOn.split("-");
  switch (month) {
    case "03": return `Весна ${year}`;
    case "06": return `Лето ${year}`;
    case "09": return `Осень ${year}`;
    default: return `Зима ${year}/${String(Number(year) + 1).slice(-2)}`;
  }
}
