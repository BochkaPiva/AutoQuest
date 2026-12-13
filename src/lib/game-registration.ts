export type GameKind = "main" | "prequel";
export type LinkedGame = { id: string; title: string; startsAt: string; coverPath?: string | null };

export type Announcement = {
  gameKind?: GameKind;
  mainGame?: LinkedGame | null;
  prequels?: LinkedGame[];
  coverPath?: string | null;
  id: string;
  title: string;
  summary: string;
  startsAt: string;
  registrationClosesAt: string;
  registrationOpen: boolean;
  hasRoom?: boolean;
  phase?: "upcoming" | "live" | "finished";
  minPlayers: number;
  maxPlayers: number;
  ranked: boolean;
  city: { slug: string; name: string; timeZone: string };
  meetingPoint: { label: string; lat: number | null; lng: number | null } | null;
};

export type GuestStatus = "pending" | "accepted" | "declined";

export type RosterWorkspace = {
  registrationOpen: boolean;
  captainRoster: {
    teamName: string;
    hasDraft: boolean;
    lockedAt: string | null;
    members: { id: string; nickname: string | null; selected: boolean; isCaptain: boolean }[];
    guests: { id: string; nickname: string | null; status: GuestStatus }[];
    lineup: { id: string; nickname: string | null; isGuest: boolean }[];
  } | null;
  guestInvites: { teamId: string; teamName: string; status: GuestStatus; lockedAt: string | null }[];
  assignment: { teamName: string; isGuest: boolean } | null;
};

export const guestLabels: Record<GuestStatus, string> = {
  pending: "Ждём ответа",
  accepted: "Гость подтвердил участие",
  declined: "Гость отклонил приглашение",
};

export function isGameId(value: unknown): value is string {
  return typeof value === "string" && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value);
}

export function gameDate(game: Announcement, timestamp = game.startsAt) {
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: game.city.timeZone, weekday: "short", day: "numeric", month: "short",
  }).format(new Date(timestamp));
}

export function gameTime(game: Announcement, timestamp = game.startsAt) {
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: game.city.timeZone, hour: "2-digit", minute: "2-digit",
  }).format(new Date(timestamp));
}
