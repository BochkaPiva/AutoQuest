import { isGameCode } from "./game-code";
import { builderCodeClass, cleanBuilderCode, codeClasses, generateBuilderCode, legacyCodeClasses, maxStageCodes,
  type BuilderCode, type BuilderPayload, type BuilderStage, type CodeClass } from "./game-builder";
import { reservedStoryCodes } from "./story-builder";

export function codePlanRows(stage: BuilderStage, allowLegacy = false) {
  const positions = new Map<CodeClass, number[]>();
  for (const [index, code] of stage.codes.entries()) {
    if (code.isBonus || !isGameCode(code.value, allowLegacy)) continue;
    const category = builderCodeClass(code);
    const codes = positions.get(category) ?? [];
    codes.push(index);
    positions.set(category, codes);
  }
  return codeClasses.map(category => {
    const codes = positions.get(category) ?? [];
    const ready = codes.length;
    const value = stage.codePlan?.[category];
    const target = typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= maxStageCodes ? value : ready;
    return { category, ready, target, missing: Math.max(0, target - ready), remove: codes.slice(target) };
  });
}

export function codePlanSummary(stage: BuilderStage, allowLegacy = false) {
  const rows = codePlanRows(stage, allowLegacy);
  const missing = rows.reduce((total, row) => total + row.missing, 0);
  const remove = rows.flatMap(row => row.remove);
  return { rows, missing, remove, overLimit: stage.codes.length + missing - remove.length > maxStageCodes };
}

export function fillCodePlan(payload: BuilderPayload, stageId?: string) {
  const targets = payload.stages.filter(stage => !stageId || stage.id === stageId);
  const plans = new Map(targets.map(stage => [stage.id, codePlanSummary(stage)]));
  const invalid = targets.find(stage => plans.get(stage.id)?.overLimit);
  if (invalid) return { payload, added: 0, removed: 0, error: `«${invalid.title.trim() || "Этап без названия"}» · сократи план до ${maxStageCodes} кодов с учётом уже созданных.` };
  if (![...plans.values()].some(plan => plan.missing || plan.remove.length)) return { payload, added: 0, removed: 0, error: null };

  const taken = new Set(payload.stages.flatMap(stage => stage.codes.map(code => cleanBuilderCode(code.value))));
  for (const code of reservedStoryCodes(payload.stages)) taken.add(code);
  let added = 0;
  let removed = 0;
  const stages = payload.stages.map(stage => {
    const plan = plans.get(stage.id);
    if (!plan || (!plan.missing && !plan.remove.length)) return stage;
    const surplus = new Set(plan.remove);
    const codes = stage.codes.filter((_, index) => !surplus.has(index));
    removed += surplus.size;
    for (const { category, missing } of plan.rows) {
      for (let index = 0; index < missing; index += 1) {
        const value = generateBuilderCode(taken, stage.codeLength);
        taken.add(value);
        codes.push({ value, difficulty: category, isBonus: false, camouflaged: false });
        added += 1;
      }
    }
    return { ...stage, codes };
  });
  const next = { ...payload, stages };
  const databaseJson = JSON.stringify(next).replace(/"(?:\\.|[^"\\])*"|[,:]/g, token => token.length === 1 ? `${token} ` : token);
  if (new TextEncoder().encode(databaseJson).length > 524288) {
    return { payload, added: 0, removed: 0, error: "Черновик достиг предельного размера. Уменьши число кодов в планах." };
  }
  return { payload: next, added, removed, error: null };
}

export type CodeSheetStage = {
  id: string;
  position: number;
  title: string;
  groups: { category: CodeClass | "story"; codes: Pick<BuilderCode, "value" | "isBonus">[] }[];
  missing: number;
  invalid: number;
};

export function codeGroupLabel(category: CodeClass | "story") {
  return category === "story" ? "Секреты" : `Класс ${category}`;
}

export function builderCodeSheet(stages: BuilderStage[], includeStory = false, allowLegacy = false): CodeSheetStage[] {
  const counts = new Map<string, number>();
  for (const value of reservedStoryCodes(stages, allowLegacy)) counts.set(value, (counts.get(value) ?? 0) + 1);
  for (const stage of stages) {
    for (const { value } of stage.codes) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return stages.flatMap((stage, index) => {
    if (stage.clockGate) return [];
    const valid = stage.codes.filter(code => isGameCode(code.value, allowLegacy) && counts.get(code.value) === 1);
    const secrets = includeStory ? stage.story?.filter(item => item.source === "secret") ?? [] : [];
    const visible = secrets.flatMap(item => {
      const value = item.code?.trim().toUpperCase();
      return value && counts.get(value) === 1 && isGameCode(value, allowLegacy) ? [{ value, isBonus: false }] : [];
    });
    const groups: CodeSheetStage["groups"] = [...codeClasses, ...legacyCodeClasses].flatMap(category => {
      const codes = valid.filter(code => builderCodeClass(code) === category);
      return codes.length ? [{ category, codes }] : [];
    });
    if (visible.length) groups.push({ category: "story", codes: visible });
    return [{
      id: stage.id, position: index + 1, title: stage.title.trim() || "Этап без названия",
      groups, missing: codePlanSummary(stage, allowLegacy).missing, invalid: stage.codes.length - valid.length + secrets.length - visible.length,
    }];
  });
}

export function builderCodeText(title: string, stages: CodeSheetStage[]) {
  return [`Коды · ${title}`, ...stages.map(stage => {
    const groups = stage.groups.map(({ category, codes }) =>
      [codeGroupLabel(category), codes.map(code => `${code.value}${code.isBonus ? " (бонус)" : ""}`).join(", ")].join("\n"));
    const notes = [
      ...(stage.missing ? [`Осталось выпустить: ${stage.missing}`] : []),
      ...(stage.invalid ? [`Есть пустые или повторяющиеся коды: ${stage.invalid}`] : []),
    ];
    return [`${stage.position}. ${stage.title}`, ...notes, ...(groups.length ? groups : ["Готовых кодов пока нет"])].join("\n");
  })].join("\n\n");
}
