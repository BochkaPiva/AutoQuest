import type { PlayerProgression } from "./player-card";

export const playerMedals = [
  { name: "Первый след", detail: "Зачти первый код", metric: "codes", goal: 1 },
  { name: "На связи", detail: "Реши первую загадку", metric: "riddles", goal: 1 },
  { name: "До финиша", detail: "Финишируй в первой игре", metric: "finishes", goal: 1 },
  { name: "По горячим следам", detail: "Зачти 25 кодов", metric: "codes", goal: 25 },
  { name: "Сотня", detail: "Зачти 100 кодов", metric: "codes", goal: 100 },
  { name: "Десять маршрутов", detail: "Финишируй в 10 играх", metric: "finishes", goal: 10 },
  { name: "Подиум", detail: "Войди в тройку зачётной игры", metric: "podiums", goal: 1 },
  { name: "Первое место", detail: "Выиграй зачётную игру", metric: "wins", goal: 1 },
] as const satisfies readonly { name: string; detail: string; metric: keyof PlayerProgression; goal: number }[];

export const playerTitles = [
  { name: "Новичок", level: 1 },
  { name: "Разведчик", level: 5 },
  { name: "Следопыт", level: 10 },
  { name: "Проводник", level: 20 },
  { name: "Легенда MADZONE", level: 30 },
] as const;

export function playerTitle(level: number) {
  return playerTitles.findLast(title => level >= title.level);
}
