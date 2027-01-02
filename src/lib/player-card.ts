import type { ProfileLook } from "./profile-look";

export type PlayerPortrait = { nickname: string; avatarVersion: string | null };
export type PlayerHistory = {
  id: string; title: string; startsAt: string; timeZone: string;
  outcome: "finished" | "closed" | "expired" | "playing" | "disqualified";
  coverPath?: string | null;
  xp?: number; codes?: number; riddles?: number;
};
export type PlayerExperienceData = { level: number } & (
  { xp: number; levelStartXp: number; nextLevelXp: number | null } |
  { xp?: never; levelStartXp?: never; nextLevelXp?: never }
);
export type PlayerProgression = {
  codes: number; riddles: number; finishes: number; podiums: number; wins: number;
  participations?: number; eCodes?: number; eGames?: number; maxClasses?: number;
  maxECodes?: number; cleanFinishes?: number; pairedFinishes?: number;
  guestFinishes?: number; finishCities?: number; maxBonusCodes?: number;
  oldGuard?: number; adminThemes?: number;
  classicFinishes?: number; sprintFinishes?: number; shumSignals?: number;
};
export type CrewSeason = { city: string; startsOn: string; place: number };
export type PlayerCardData = PlayerPortrait & {
  own: boolean;
  look?: ProfileLook;
  lookRevision?: number;
  name: string | null;
  showName?: boolean;
  city: string;
  games: number;
  wins: number | null;
  codes: number;
  experience?: PlayerExperienceData;
  progression?: PlayerProgression | null;
  canInvite: boolean;
  team: {
    name: string; members: PlayerPortrait[]; finishes?: number; title?: string | null;
    seasonTitles?: CrewSeason[];
  } | null;
  history: PlayerHistory[];
};

export type PlayerPreviews = Record<string, { avatarVersion: string | null; look: PlayerCardData["look"] | null }>;

export const profileBanner = "/images/profile-default-banner.webp";
export const defaultPortrait = "/images/profile-default-avatar.webp";

export function avatarUrl(player: PlayerPortrait) {
  return player.avatarVersion ? `/api/players/${encodeURIComponent(player.nickname)}/avatar?v=${player.avatarVersion}` : defaultPortrait;
}

export function historyDate(game: PlayerHistory) {
  return new Intl.DateTimeFormat("ru", { day: "numeric", month: "short", timeZone: game.timeZone })
    .format(new Date(game.startsAt));
}

export const historyOutcomes: Record<PlayerHistory["outcome"], string> = {
  playing: "В игре",
  disqualified: "Дисквалификация",
  finished: "Финиш",
  closed: "Игра завершена",
  expired: "Время вышло",
};
