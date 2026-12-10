import { isGameId, type Announcement } from "./game-registration";

export type MiniCatalog = { homeCity: string; games: Announcement[]; joined: string[] };

export function miniAppGame(start: string | null) {
  const game = start?.startsWith("game_") ? start.slice(5) : null;
  return isGameId(game) ? game : null;
}

export function inMiniApp(url: string) {
  return `${url}${url.includes("?") ? "&" : "?"}mini=1`;
}
