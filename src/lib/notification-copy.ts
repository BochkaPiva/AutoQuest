import { createHash } from "node:crypto";

const headings = {
  hint: ["Подсказка от организатора"],
  message: ["Сообщение организатора"],
  start: ["Игра началась", "Старт дан", "Экипажи, на старт"],
  pause: ["Игра на паузе"],
  resume: ["Игра продолжилась"],
  finish: ["Игра завершена"],
  riddle_solved: ["Локация открыта", "Точка на карте", "Есть координаты"],
  stage_opened: ["Открыт новый этап", "Следующее задание готово", "Пора на следующий этап"],
  team_finished: ["Экипаж на финише", "Экипаж завершил маршрут"],
  results_confirmed: ["Итоги утверждены", "Результаты опубликованы", "Итоги уже в MADZONE"],
  incident_skip: ["Маршрут обновлён"],
  incident_reinstate: ["Экипаж возвращён в игру"],
} as const;

export function noticeHeading(kind: string, event: string) {
  if (!Object.hasOwn(headings, kind)) return "Событие игры";
  const options = headings[kind as keyof typeof headings];
  if (options.length === 1) return options[0];
  const variant = createHash("sha256").update(event).digest().readUInt32BE();
  return options[variant % options.length];
}
