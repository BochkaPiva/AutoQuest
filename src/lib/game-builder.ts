import { isGameId } from "./game-registration";
import type { GameMedia, GameMediaSlot } from "./game-media";

export const codeClasses = ["A", "B", "C", "D", "E"] as const;
export type BuilderCode = { value: string; difficulty: (typeof codeClasses)[number]; camouflaged: boolean; isBonus: boolean };
export type BuilderMediaAsset = GameMedia & { name?: string };
export type BuilderStage = {
  id: string;
  title: string;
  task: string;
  pointLabel: string;
  latitude: number | null;
  longitude: number | null;
  riddle: string;
  answers: string[];
  codes: BuilderCode[];
  hint: string;
  hintDelaySeconds: number;
  media?: Partial<Record<GameMediaSlot, BuilderMediaAsset>>;
};

export type BuilderPayload = {
  title: string;
  summary: string;
  startsAt: string;
  registrationClosesAt: string;
  meetingPoint: string;
  durationMinutes: number;
  minPlayers: number;
  maxPlayers: number;
  ranked: boolean;
  stages: BuilderStage[];
};

export type BuilderCity = { slug: string; name: string; timeZone: string; remaining?: number | null };
export type BuilderSummary = {
  id: string;
  title: string;
  city: string;
  status: "draft" | "published" | "pending" | "changes_requested" | "archived";
  reviewNote?: string | null;
  version: number;
  gameId: string | null;
  updatedAt: string;
};
export const builderStatus = {
  draft: "Черновик", published: "Опубликована", pending: "На модерации",
  changes_requested: "На доработке", archived: "В архиве",
} as const;
export type BuilderDraft = BuilderSummary & { payload: BuilderPayload };
export type BuilderWorkspace = { cities: BuilderCity[]; drafts: BuilderSummary[]; draft: BuilderDraft | null };
export type BuilderIssue = { field: string; message: string; step?: string };

export const emptyBuilderPayload: BuilderPayload = {
  title: "", summary: "", startsAt: "", registrationClosesAt: "", meetingPoint: "",
  durationMinutes: 90, minPlayers: 2, maxPlayers: 6, ranked: false, stages: [],
};

export function newBuilderStage(): BuilderStage {
  return {
    id: crypto.randomUUID(), title: "", task: "", pointLabel: "", latitude: null, longitude: null,
    riddle: "", answers: [], codes: [], hint: "", hintDelaySeconds: 30,
  };
}

export function generateBuilderCode(taken: Set<string>) {
  const alphabet = "ACDEFHJKMNPQRTUVWXY3479";
  const limit = 2 ** 32 - (2 ** 32 % alphabet.length);
  const random = new Uint32Array(1);
  let code = "";
  do {
    code = "";
    while (code.length < 5) {
      crypto.getRandomValues(random);
      if (random[0] < limit) code += alphabet[random[0] % alphabet.length];
    }
  } while (taken.has(code));
  return code;
}

export function cleanBuilderCode(value: string) {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5);
}

const localTimestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export function validateBuilder(payload: BuilderPayload): BuilderIssue[] {
  const issues: BuilderIssue[] = [];
  function add(field: string, message: string, step?: string) { issues.push({ field, message, step }); }
  if (payload.title.trim().length < 3) add("title", "Укажи название игры.");
  if (!localTimestamp.test(payload.startsAt)) add("startsAt", "Укажи дату и время старта.");
  if (!localTimestamp.test(payload.registrationClosesAt)) add("registrationClosesAt", "Укажи, когда закрывается регистрация.");
  else if (payload.registrationClosesAt > payload.startsAt) add("registrationClosesAt", "Регистрация должна закрыться до старта.");
  if (!payload.meetingPoint.trim()) add("meetingPoint", "Укажи точку сбора.");
  if (!Number.isInteger(payload.durationMinutes) || payload.durationMinutes < 1 || payload.durationMinutes > 1440)
    add("durationMinutes", "Длительность должна быть от 1 до 1440 минут.");
  if (!Number.isInteger(payload.minPlayers) || !Number.isInteger(payload.maxPlayers) || payload.minPlayers < 1 ||
    payload.maxPlayers < payload.minPlayers || payload.maxPlayers > 20) add("minPlayers", "Укажи допустимый состав от 1 до 20 игроков.");
  if (!payload.stages.length) add("stages", "Добавь хотя бы один этап.");
  const checked = new Set<string>();
  for (const [index, stage] of payload.stages.entries()) {
    const number = index + 1;
    if (!stage.title.trim()) add("stage-title", `Этап ${number}. Укажи название.`, stage.id);
    if (!stage.task.trim() && !stage.media?.task) add("stage-task", `Этап ${number}. Добавь задание.`, stage.id);
    if (!stage.codes.some(({ isBonus }) => !isBonus)) add("stage-codes", `Этап ${number}. Добавь обязательный код.`, stage.id);
    const gated = Boolean(stage.riddle.trim() || stage.media?.riddle || stage.answers.length);
    const usesPoint = Boolean(gated || stage.pointLabel.trim() || stage.latitude !== null || stage.longitude !== null);
    if (usesPoint && (!stage.pointLabel.trim() || stage.latitude === null || stage.longitude === null ||
      Math.abs(stage.latitude) > 90 || Math.abs(stage.longitude) > 180)) add("stage-point", `Этап ${number}. Укажи название точки и обе координаты.`, stage.id);
    if (gated && ((!stage.riddle.trim() && !stage.media?.riddle) || !stage.answers.some(answer => answer.trim())))
      add("stage-answer", `Этап ${number}. Заполни загадку и добавь ответ.`, stage.id);
    if ((stage.hint.trim() || stage.media?.hint) && (!Number.isInteger(stage.hintDelaySeconds) || stage.hintDelaySeconds < 0 || stage.hintDelaySeconds > payload.durationMinutes * 60))
      add("stage-hint", `Этап ${number}. Проверь время подсказки.`, stage.id);
    for (const code of stage.codes) {
      const value = cleanBuilderCode(code.value);
      if (value.length !== 5) add("stage-codes", `Этап ${number}. Код состоит из пяти символов.`, stage.id);
      else if (checked.has(value)) add("stage-codes", `Этап ${number}. Код ${value} уже используется.`, stage.id);
      checked.add(value);
    }
  }
  return issues;
}

export function draftBuilderPath(draftId: string) {
  return isGameId(draftId) ? `/operations/builder/${draftId}` : "/operations/builder";
}

export function builderCityTitle(city: string, cities: BuilderCity[]) {
  return cities.find(({ slug }) => slug === city)?.name ?? city;
}
