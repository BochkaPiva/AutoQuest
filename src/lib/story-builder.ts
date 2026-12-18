import { isGameCode } from "./game-code";
import type { BuilderIssue, BuilderMediaAsset, BuilderStage } from "./game-builder";
import { gameMediaLimit, isGameMediaMime } from "./game-media";
import { isGameId } from "./game-registration";

export const maxStoryItems = 64;
export const storyKindLabels = {
  clue: "Улика", key: "Ключ", fragment: "Фрагмент", tool: "Инструмент", token: "Жетон", souvenir: "Сувенир",
} as const;
export const storySourceLabels = {
  secret: "Секретный код", channel: "Второй канал", set: "Комплект",
} as const;

export type StoryItem = {
  id: string;
  title: string;
  text: string;
  kind: keyof typeof storyKindLabels;
  source: keyof typeof storySourceLabels;
  code?: string;
  requires?: string[];
  reaction?: string;
  media?: BuilderMediaAsset;
  reveal?: string;
};

export function storyCatalog(stages: BuilderStage[]) {
  return stages.flatMap((stage, index) => (stage.story ?? []).map(item => ({ stage, index, item })));
}

// Mark every set that directly or indirectly needs this item. Those sets cannot be its ingredients.
export function storyDependents(catalog: ReturnType<typeof storyCatalog>, id: string) {
  const dependents = new Set([id]);
  for (const target of dependents) {
    for (const { item } of catalog) {
      if (item.source === "set" && item.requires?.includes(target)) dependents.add(item.id);
    }
  }
  return dependents;
}

export function reservedStoryCodes(stages: BuilderStage[], allowLegacy = false) {
  return stages.flatMap(stage => stage.clockGate ? stage.answers : (stage.story ?? [])
    .flatMap(item => item.source === "secret" && item.code ? [item.code] : []))
    .map(code => code.trim().toUpperCase()).filter(code => isGameCode(code, allowLegacy));
}

export function validateStory(stages: BuilderStage[]): BuilderIssue[] {
  const catalog = storyCatalog(stages);
  if (!catalog.length) return [];
  const issues: BuilderIssue[] = [];
  const byId = new Map(catalog.map(row => [row.item.id, row]));
  const used = new Set(stages.flatMap(stage => stage.clockGate ? stage.answers : stage.codes.map(code => code.value))
    .map(code => code.trim().toUpperCase()));
  for (const [position, { stage, index, item }] of catalog.entries()) {
    const name = item.title.trim() || `Предмет №${(stage.story?.indexOf(item) ?? 0) + 1}`;
    function warn(message: string) {
      issues.push({ step: stage.id, field: stage.clockGate ? "stage-task" : `stage-story-${item.id}`,
        message: `Этап ${index + 1}. ${name} · ${message}` });
    }
    if (position === maxStoryItems) warn(`На игру можно добавить до ${maxStoryItems} предметов.`);
    if (stage.clockGate) warn("Перенеси предмет на игровой этап.");
    if (!isGameId(item.id) || byId.get(item.id)?.item !== item) warn("Создай предмет заново. Повреждён идентификатор.");
    if (!item.title.trim() || item.title.length > 80) warn("Укажи название до 80 символов.");
    if (!item.text.trim() || item.text.length > 1200) warn("Добавь описание до 1 200 символов.");
    if ((item.reaction?.length ?? 0) > 240) warn("Сократи реплику ШУМа до 240 символов.");
    if ((item.reveal?.length ?? 0) > 1200) warn("Сократи результат применения до 1 200 символов.");
    const media = item.media;
    if (media && (!isGameId(media.id) || !isGameMediaMime(media.mime) || !Number.isInteger(media.bytes)
      || media.bytes < 1 || media.bytes > gameMediaLimit(media.mime))) warn("Замени или удали повреждённое вложение.");
    if (!Object.hasOwn(storyKindLabels, item.kind)) warn("Выбери тип предмета.");
    if (item.source === "secret") {
      const code = item.code?.trim().toUpperCase() ?? "";
      if (!isGameCode(code)) warn("Секретный код должен содержать от 3 до 7 цифр.");
      else if (used.has(code)) warn(`Код ${code} уже используется. Выбери другой.`);
      used.add(code);
    } else if (item.source === "channel") {
      if (!stage.channel) warn("Включи второй канал на этапе или измени способ получения.");
    } else if (item.source === "set") {
      const refs = item.requires ?? [];
      const blocked = storyDependents(catalog, item.id);
      if (refs.length < 2 || new Set(refs).size !== refs.length) warn("Выбери хотя бы два разных предмета.");
      if (refs.some(id => !byId.has(id))) warn("В комплекте есть удалённый предмет. Замени его.");
      if (refs.some(id => (byId.get(id)?.index ?? 0) > index)) warn("Для комплекта нужны предметы с этого или предыдущих этапов.");
      if (refs.some(id => blocked.has(id))) warn("Предмет зависит от самого себя. Проверь состав комплекта.");
    } else warn("Выбери способ получения.");
  }
  return issues;
}
