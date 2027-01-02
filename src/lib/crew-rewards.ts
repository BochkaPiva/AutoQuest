// A pin follows its series as results are confirmed or reopened.
export const crewSeries = [
  { key: "wins", name: "Поул-позиция", label: "Победы", goals: [1, 3, 5, 10, 25] },
  { key: "points", name: "Высшая лига", label: "Очки в зачёте", goals: [1, 25, 75, 150, 300] },
  { key: "podiums", name: "На пьедестале", label: "Финиши в тройке", goals: [1, 5, 10, 20, 40] },
  { key: "games", name: "Дальний свет", label: "Игры", goals: [1, 5, 15, 30, 60] },
] as const;
const grades = ["bronze", "silver", "gold", "platinum", "diamond"];
const metals = ["Бронза", "Серебро", "Золото", "Платина", "MADZONE"];
export type CrewPin = typeof crewSeries[number]["key"];
export type CrewSummary = Record<CrewPin, number> & { pins: CrewPin[] | null };
export type CrewRecord = CrewSummary & {
  mean: number | null; best: number | null; ranked: number; recent: number[]; revision: number;
};

export function crewLevel(stats: CrewSummary) {
  const xp = stats.games * 100 + stats.podiums * 50 + stats.wins * 50;
  return { xp, level: 1 + Math.floor(xp / 500), remaining: 500 - xp % 500 };
}

export function crewAwards(stats: CrewSummary) {
  return crewSeries.map(({ key, name, label, goals }) => {
    const value = stats[key];
    const rank = goals.filter(goal => value >= goal).length;
    const index = Math.max(0, rank - 1);
    const id = `crew-${key}-${grades[index]}`;
    const detail = `${label} · ${value}${rank < goals.length ? " из " + goals[rank] : " · максимум"}`;
    return {
      key, id, name, value, goals, rank, detail, label, material: metals[index],
      image: `/images/rewards/crews/${id}-128.webp`,
      largeImage: `/images/rewards/crews/${id}-512.webp`,
    };
  });
}
export type CrewMedal = ReturnType<typeof crewAwards>[number];

export function displayAwards(stats: CrewSummary) {
  const earned = crewAwards(stats).filter(medal => medal.rank > 0);
  if (!stats.pins) return earned.sort((a, b) => b.rank - a.rank).slice(0, 3);
  return stats.pins.flatMap(key => earned.filter(medal => medal.key === key));
}
