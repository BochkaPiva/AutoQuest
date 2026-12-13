export const gameCovers = [
  { id: "night-line", label: "Ночная линия", src: "/images/game-covers/night-line.jpg" },
  { id: "night-city", label: "Набережная", src: "/images/game-covers/night-city.webp" },
  { id: "night-crew", label: "Экипаж", src: "/images/game-covers/night-crew.webp" },
  { id: "night-finish", label: "Финиш", src: "/images/game-covers/night-finish.webp" },
  { id: "night-street", label: "Промзона", src: "/images/game-covers/night-street.webp" },
  { id: "night-car", label: "У склада", src: "/images/game-covers/night-car.webp" },
] as const;

export type GameCover = (typeof gameCovers)[number]["id"];

// Stable across drafts, published games and old announcements without a cover.
export function gameCover(game: { title: string; cover?: GameCover; coverPath?: string | null }) {
  const chosen = gameCovers.find(item => item.id === game.cover || item.src === game.coverPath);
  if (chosen) return chosen;
  let hash = 0;
  for (const char of game.title.trim()) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  return gameCovers[hash % gameCovers.length];
}
