import { isGameCode } from "./game-code";
import { isGameId, type GameKind, type LinkedGame } from "./game-registration";
import { validChannel, type SavedChannel } from "./second-channel";
import { validateStory, type StoryItem } from "./story-builder";
import type { GameMedia, GameMediaSlot } from "./game-media";
import type { LocationRecord } from "./locations";
import { maxRiddleVariants, riddleMatches, validRiddleAnswer } from "./game-riddle";

export const codeClasses = ["A", "B", "G", "E", "N", "ABG"] as const;
export const legacyCodeClasses = ["C", "D"] as const;
export type CodeClass = (typeof codeClasses)[number] | (typeof legacyCodeClasses)[number];
export type CodePlan = Partial<Record<(typeof codeClasses)[number], number>>;
export const maxStageCodes = 100;
export type BuilderCode = { value: string; difficulty: CodeClass; camouflaged: boolean; isBonus: boolean; isShumSignal?: boolean };
export const gameFormatLabels = { classic: "Классика", sprint: "Спринт" } as const;
export const sprintDuration = { min: 30, max: 90 } as const;

export function builderCodeClass(code: BuilderCode): CodeClass {
  return code.camouflaged ? "N" : code.difficulty;
}
export type BuilderMediaAsset = GameMedia & { name?: string };
export type BuilderHint = {
  id: string;
  phase: "riddle" | "search";
  delaySeconds: number;
  text: string;
  media?: BuilderMediaAsset;
};
export const maxStageHints = 6;
export type StageCompletion = {
  threshold: number | null;
  skipLimit: number;
  skipPenaltyMinutes: number;
  surrenderAfterMinutes: number | null;
};

export function surrenderPenalty(timerSeconds: number, threshold: number, credited: number) {
  return threshold > 0 ? Math.round(timerSeconds * Math.max(0, threshold - credited) / threshold) : 0;
}
export const defaultStageCompletion: StageCompletion = {
  threshold: null, skipLimit: 0, skipPenaltyMinutes: 0, surrenderAfterMinutes: null,
};
export type ClockGate = "start" | "pause";
export const clockGateLabels = { start: "Запуск часов экипажа", pause: "Пауза часов экипажа" } as const;
export type BuilderStage = {
  channel?: SavedChannel;
  story?: StoryItem[];
  locationId?: string;
  id: string;
  title: string;
  task: string;
  pointLabel: string;
  latitude: number | null;
  longitude: number | null;
  gisUrl?: string;
  yandexUrl?: string;
  riddle: string;
  reviewSolution?: string;
  answers: string[];
  clockGate?: ClockGate;
  codes: BuilderCode[];
  codePlan?: CodePlan;
  codeLength?: number;
  hint: string;
  hintDelaySeconds: number;
  hints?: BuilderHint[];
  completion?: StageCompletion;
  media?: Partial<Record<GameMediaSlot, BuilderMediaAsset>>;
};

export type BuilderPayload = {
  gameKind?: GameKind;
  gameFormat?: keyof typeof gameFormatLabels;
  mainGameId?: string;
  prequelId?: string;
  cover?: import("./game-covers").GameCover;
  title: string;
  summary: string;
  intro?: string;
  introMedia?: BuilderMediaAsset;
  territory?: string;
  equipment?: string;
  lateBonuses?: boolean;
  startsAt: string;
  registrationClosesAt: string;
  meetingPoint: string;
  durationMinutes: number;
  minPlayers: number;
  maxPlayers: number;
  ranked: boolean;
  stages: BuilderStage[];
};

export type BuilderCity = { slug: string; name: string; timeZone: string; remaining?: number | null; reserved?: number; requiresMfa?: boolean };
export function builderHasQuota(city: BuilderCity) {
  return city.remaining == null || city.remaining > (city.reserved ?? 0);
}
export type BuilderSummary = {
  gameKind?: GameKind;
  id: string;
  title: string;
  city: string;
  status: "draft" | "published" | "pending" | "changes_requested" | "rejected" | "archived";
  reviewNote?: string | null;
  version: number;
  gameId: string | null;
  updatedAt: string;
};
export const builderStatus = {
  draft: "Черновик", published: "Опубликована", pending: "На согласовании",
  changes_requested: "На доработке", rejected: "Отклонена", archived: "В архиве",
} as const;
export type BuilderDraft = BuilderSummary & {
  payload: BuilderPayload;
  mainGames?: LinkedGame[];
  prequelGames?: LinkedGame[];
  publishedLinks?: LinkedGame[];
  mainGame?: LinkedGame | null;
  prequel?: LinkedGame | null;
  reviewer?: boolean;
  canDecide?: boolean;
  quotaReserved?: boolean;
};
export const gameKindLabels = { main: "Основная игра", prequel: "Приквел" } as const;
export type BuilderWorkspace = { cities: BuilderCity[]; drafts: BuilderSummary[]; draft: BuilderDraft | null };
export type BuilderIssue = { field: string; message: string; step?: string };

export const emptyBuilderPayload: BuilderPayload = {
  gameKind: "main",
  gameFormat: "classic",
  title: "", summary: "", startsAt: "", registrationClosesAt: "", meetingPoint: "",
  durationMinutes: 90, minPlayers: 2, maxPlayers: 6, ranked: false, stages: [],
};

export function setShumSignal(stages: BuilderStage[], stageId: string, index: number, enabled: boolean) {
  return stages.map(stage => {
    if (stage.id !== stageId && !stage.codes.some(code => code.isShumSignal)) return stage;
    return { ...stage, codes: stage.codes.map((code, position) => {
      const selected = enabled && !stage.clockGate && stage.id === stageId && index === position;
      return selected || code.isShumSignal ? { ...code, isShumSignal: selected || undefined } : code;
    }) };
  });
}

export function newBuilderStage(): BuilderStage {
  return {
    id: crypto.randomUUID(), title: "", task: "", pointLabel: "", latitude: null, longitude: null,
    riddle: "", answers: [], codes: [], hint: "", hintDelaySeconds: 30, hints: [], completion: { ...defaultStageCompletion },
  };
}

export function generateBuilderCode(taken: Set<string>, length = 5): string {
  const size = Number.isInteger(length) && length >= 3 && length <= 7 ? length : 5;
  const pool = 10 ** size;
  const start = crypto.getRandomValues(new Uint32Array(1))[0] % pool;
  for (let offset = 0; offset < pool; offset++) {
    const code = String((start + offset) % pool).padStart(size, "0");
    if (!taken.has(code)) return code;
  }
  // Large routes can exhaust all 1,000 short labels.
  return generateBuilderCode(taken, size + 1);
}

export function cleanBuilderCode(value: string) {
  return value.trim().toUpperCase();
}

const localTimestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const mapPatterns = {
  gisUrl: /^https:\/\/(?:2gis\.(?:ru|com)|go\.2gis\.com)(?:\/|\?|#|$)/i,
  yandexUrl: /^https:\/\/(?:yandex\.(?:ru|com|kz)|ya\.ru)\/(?:maps|navi|-)(?:\/|\?|#|$)/i,
};
const mapFields = ["gisUrl", "yandexUrl"] as const;

export function builderMapUrl(provider: (typeof mapFields)[number], value?: string) {
  const link = value?.trim();
  return link && link.length <= 2000 && !/[\s\\]/u.test(link) && mapPatterns[provider].test(link) ? link : null;
}

export function appendLocation(payload: BuilderPayload, city: string, location: LocationRecord): BuilderPayload {
  const { stages } = payload;
  if (city !== location.city || stages.length >= 99 || stages.some(stage => stage.locationId === location.id)) return payload;
  const { id, title, address, lat, lng, url } = location;
  const label = address && address !== title ? `${title} · ${address}` : title;
  // The crew sees the stage title before solving a riddle. Keep the place in the gated point.
  const stage: BuilderStage = {
    ...newBuilderStage(), locationId: id, title: `Этап ${stages.length + 1}`,
    pointLabel: label.length <= 220 ? label : address, latitude: lat, longitude: lng,
    gisUrl: builderMapUrl("gisUrl", url) ?? undefined, yandexUrl: builderMapUrl("yandexUrl", url) ?? undefined,
  };
  return { ...payload, stages: [...stages, stage] };
}

export function stageCompletionLimits(required: number, threshold: number | null) {
  const target = threshold ?? required;
  const valid = Number.isInteger(target) && target >= 1 && target <= required;
  return { target, valid, maxSkips: valid ? Math.min(target, required - target) : 0 };
}

export function validateBuilder(payload: BuilderPayload): BuilderIssue[] {
  const issues: BuilderIssue[] = [];
  function add(field: string, message: string, step?: string) { issues.push({ field, message, step }); }
  if (payload.title.trim().length < 3) add("title", "Укажи название игры.");
  if (!localTimestamp.test(payload.startsAt)) add("startsAt", "Укажи дату и время старта.");
  if (!localTimestamp.test(payload.registrationClosesAt)) add("registrationClosesAt", "Укажи, когда закрывается регистрация.");
  else if (payload.registrationClosesAt > payload.startsAt) add("registrationClosesAt", "Регистрация должна закрыться до старта.");
  if (!payload.meetingPoint.trim()) add("meetingPoint", "Укажи точку сбора.");
  if ((payload.territory?.length ?? 0) > 400) add("territory", "Сократи описание территории до 400 символов.");
  if ((payload.equipment?.length ?? 0) > 1200) add("equipment", "Сократи список снаряжения до 1200 символов.");
  if (payload.gameFormat === "sprint" && (!Number.isInteger(payload.durationMinutes) ||
      payload.durationMinutes < sprintDuration.min || payload.durationMinutes > sprintDuration.max))
    add("durationMinutes", "Спринт длится от 30 до 90 минут. Измени время или выбери «Классика».");
  else if (!Number.isInteger(payload.durationMinutes) || payload.durationMinutes < 1 || payload.durationMinutes > 1440)
    add("durationMinutes", "Длительность должна быть от 1 до 1440 минут.");
  if (!Number.isInteger(payload.minPlayers) || !Number.isInteger(payload.maxPlayers) || payload.minPlayers < 1 ||
    payload.maxPlayers < payload.minPlayers || payload.maxPlayers > 20) add("minPlayers", "Укажи допустимый состав от 1 до 20 игроков.");
  if (!payload.stages.length) add("stages", "Добавь хотя бы один этап.");
  const checked = new Set<string>();
  let hasSignal = false;
  for (const [index, stage] of payload.stages.entries()) {
    const number = index + 1;
    const channel = stage.channel;
    if (channel && (stage.clockGate || !validChannel(channel)))
      add("stage-task", `Этап ${number}. Заполни все поля второго канала или отключи его.`, stage.id);
    if (!stage.title.trim()) add("stage-title", `Этап ${number}. Укажи название.`, stage.id);
    if (stage.clockGate) {
      if (stage.codes.some(code => code.isShumSignal))
        add("stage-clock-answer", `Этап ${number}. Пасхалку ШУМа можно поставить только на код локации.`, stage.id);
      if (!stage.task.trim()) add("stage-task", `Этап ${number}. Добавь инструкцию экипажу.`, stage.id);
      if (stage.answers.length !== 1 || !isGameCode(stage.answers[0]))
        add("stage-clock-answer", `Этап ${number}. Код заглушки должен содержать от 3 до 7 цифр.`, stage.id);
      if (index === payload.stages.length - 1 ||
          (stage.clockGate === "pause" && (index === 0 || payload.stages[index + 1]?.clockGate !== "start")) ||
          (stage.clockGate === "start" && index > 0 && payload.stages[index - 1]?.clockGate !== "pause"))
        add("stage-clock-order", `Этап ${number}. Поставь запуск в начало маршрута или сразу после паузы. После последней заглушки нужна локация.`, stage.id);
      continue;
    }
    if (!stage.task.trim() && !stage.media?.task) add("stage-task", `Этап ${number}. Добавь задание.`, stage.id);
    if (!stage.codes.some(({ isBonus }) => !isBonus)) add("stage-codes", `Этап ${number}. Добавь обязательный код.`, stage.id);
    if (stage.completion) {
      const required = stage.codes.filter(code => !code.isBonus).length;
      const { threshold, skipLimit, skipPenaltyMinutes, surrenderAfterMinutes } = stage.completion;
      const { valid, maxSkips } = stageCompletionLimits(required, threshold);
      if (!valid)
        add("stage-completion", `Этап ${number}. Порог должен быть от 1 до числа основных кодов.`, stage.id);
      if (valid && (!Number.isInteger(skipLimit) || skipLimit < 0 || skipLimit > maxSkips))
        add("stage-skips", `Этап ${number}. При этом пороге доступно до ${maxSkips} сливов.`, stage.id);
      if (!Number.isInteger(skipPenaltyMinutes) || (skipLimit > 0 && skipPenaltyMinutes < 1) || skipPenaltyMinutes < 0 || skipPenaltyMinutes > 1440)
        add("stage-penalty", `Этап ${number}. Проверь штраф за один слив.`, stage.id);
      if (surrenderAfterMinutes !== null && (!Number.isInteger(surrenderAfterMinutes) ||
        surrenderAfterMinutes < 1 || surrenderAfterMinutes >= payload.durationMinutes))
        add("stage-surrender", `Этап ${number}. Сдаться можно по таймеру короче общей длительности игры.`, stage.id);
    }
    const gated = Boolean(stage.riddle.trim() || stage.media?.riddle || stage.answers.length);
    const usesPoint = Boolean(gated || stage.pointLabel.trim() || stage.latitude !== null || stage.longitude !== null ||
      stage.gisUrl?.trim() || stage.yandexUrl?.trim());
    if (usesPoint && !stage.pointLabel.trim())
      add("stage-point", `Этап ${number}. Укажи название или адрес точки.`, stage.id);
    const { latitude, longitude } = stage;
    if ((latitude !== null || longitude !== null) && (latitude === null || longitude === null ||
      !Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180))
      add("stage-coordinates", `Этап ${number}. Заполни обе координаты в допустимых пределах или оставь обе пустыми.`, stage.id);
    for (const field of mapFields) {
      if (stage[field]?.trim() && !builderMapUrl(field, stage[field]))
        add("stage-point", `Этап ${number}. Проверь HTTPS-ссылку на ${field === "gisUrl" ? "2ГИС" : "Яндекс Карты"}.`, stage.id);
    }
    if (gated) {
      const variants = stage.answers.filter(answer => answer.trim());
      if ((!stage.riddle.trim() && !stage.media?.riddle) || !variants.length)
        add("stage-answer", `Этап ${number}. Заполни загадку и добавь хотя бы один ответ.`, stage.id);
      if (stage.answers.length > maxRiddleVariants || variants.some(answer => !validRiddleAnswer(answer)))
        add("stage-answer", `Этап ${number}. Можно добавить до 10 вариантов по 120 символов в одну строку.`, stage.id);
      if (variants.some((answer, at) => variants.slice(0, at).some(variant => riddleMatches(variant, answer))))
        add("stage-answer", `Этап ${number}. Удали повторяющиеся варианты ответа.`, stage.id);
    }
    if ((stage.reviewSolution?.length ?? 0) > 2500)
      add("stage-solution", `Этап ${number}. Сократи разбор загадки до 2500 символов.`, stage.id);
    if ((stage.hint.trim() || stage.media?.hint) && (!Number.isInteger(stage.hintDelaySeconds) || stage.hintDelaySeconds < 0 || stage.hintDelaySeconds > payload.durationMinutes * 60))
      add("stage-hint", `Этап ${number}. Проверь время подсказки.`, stage.id);
    if (stage.hints && (stage.hints.length > maxStageHints || stage.hints.some(hint =>
      (hint.phase === "riddle" && !gated) || (!hint.text.trim() && !hint.media) || hint.text.length > 1200 ||
      !Number.isInteger(hint.delaySeconds) || hint.delaySeconds < 0 || hint.delaySeconds >= payload.durationMinutes * 60)))
      add("stage-hint", `Этап ${number}. Проверь содержимое подсказок, шаг показа и задержку.`, stage.id);
    for (const code of stage.codes) {
      if (code.isShumSignal) {
        if (hasSignal) add("stage-codes", `Этап ${number}. Оставь только одну пасхалку ШУМа на всю игру.`, stage.id);
        hasSignal = true;
      }
      const value = cleanBuilderCode(code.value);
      if (!isGameCode(value)) add("stage-codes", `Этап ${number}. Код должен содержать от 3 до 7 цифр.`, stage.id);
      else if (checked.has(value)) add("stage-codes", `Этап ${number}. Код ${value} уже используется.`, stage.id);
      checked.add(value);
    }
  }
  return issues.concat(validateStory(payload.stages));
}

export function draftBuilderPath(draftId: string) {
  return isGameId(draftId) ? `/operations/builder/${draftId}` : "/operations/builder";
}

export function builderCityTitle(city: string, cities: BuilderCity[]) {
  return cities.find(({ slug }) => slug === city)?.name ?? city;
}
