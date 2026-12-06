export function normalizeHandle(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const handle = value.trim().replace(/^@/, "");
  return /^[A-Za-z0-9_]{3,24}$/.test(handle) ? handle.toLowerCase() : null;
}

export function playerHandle(nickname: string | null): string {
  const handle = normalizeHandle(nickname);
  return handle ? `@${handle}` : "Участник без ника";
}

export type PlayerProfile = {
  nickname: string | null;
  display_name: string | null;
  home_city: string | null;
};

export type PlayerStats = {
  games: number;
  codes: number;
  bonuses: number;
};

export type PlayerCity = { slug: string; name: string; timeZone: string };

export function playerIsReady(profile: PlayerProfile | null | undefined): boolean {
  return Boolean(normalizeHandle(profile?.nickname) && profile?.home_city);
}
