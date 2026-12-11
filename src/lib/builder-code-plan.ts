import { builderCodeClass, cleanBuilderCode, codeClasses, generateBuilderCode, legacyCodeClasses, maxStageCodes,
  type BuilderCode, type BuilderPayload, type BuilderStage, type CodeClass } from "./game-builder";

export function codePlanRows(stage: BuilderStage) {
  const counts = new Map<CodeClass, number>();
  const seen = new Set<string>();
  for (const code of stage.codes) {
    if (code.isBonus || !/^[A-Z0-9]{5}$/.test(code.value) || seen.has(code.value)) continue;
    seen.add(code.value);
    const category = builderCodeClass(code);
    counts.set(category, (counts.get(category) ?? 0) + 1);
  }
  return codeClasses.map(category => {
    const ready = counts.get(category) ?? 0;
    const value = stage.codePlan?.[category];
    const target = typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= maxStageCodes ? value : ready;
    return { category, ready, target, missing: Math.max(0, target - ready) };
  });
}

export function codePlanSummary(stage: BuilderStage) {
  const rows = codePlanRows(stage);
  const missing = rows.reduce((total, row) => total + row.missing, 0);
  return { rows, missing, overLimit: stage.codes.length + missing > maxStageCodes };
}

export function fillCodePlan(payload: BuilderPayload, stageId?: string) {
  const targets = payload.stages.filter(stage => !stageId || stage.id === stageId);
  const plans = new Map(targets.map(stage => [stage.id, codePlanSummary(stage)]));
  const invalid = targets.find(stage => plans.get(stage.id)?.overLimit);
  if (invalid) return { payload, added: 0, error: `«${invalid.title.trim() || "Этап без названия"}» · сократи план до ${maxStageCodes} кодов с учётом уже созданных.` };
  if (![...plans.values()].some(plan => plan.missing)) return { payload, added: 0, error: null };

  const taken = new Set(payload.stages.flatMap(stage => stage.codes.map(code => cleanBuilderCode(code.value))));
  let added = 0;
  const stages = payload.stages.map(stage => {
    const plan = plans.get(stage.id);
    if (!plan?.missing) return stage;
    const codes = [...stage.codes];
    for (const { category, missing } of plan.rows) {
      for (let index = 0; index < missing; index += 1) {
        const value = generateBuilderCode(taken);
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
    return { payload, added: 0, error: "Черновик достиг предельного размера. Уменьши число кодов в планах." };
  }
  return { payload: next, added, error: null };
}

export type CodeSheetStage = {
  id: string;
  position: number;
  title: string;
  groups: { category: CodeClass; codes: BuilderCode[] }[];
  missing: number;
  invalid: number;
};

export function builderCodeSheet(stages: BuilderStage[]): CodeSheetStage[] {
  const counts = new Map<string, number>();
  for (const stage of stages) {
    for (const { value } of stage.codes) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return stages.map((stage, index) => {
    const valid = stage.codes.filter(code => /^[A-Z0-9]{5}$/.test(code.value) && counts.get(code.value) === 1);
    return {
      id: stage.id, position: index + 1, title: stage.title.trim() || "Этап без названия",
      groups: [...codeClasses, ...legacyCodeClasses].flatMap(category => {
        const codes = valid.filter(code => builderCodeClass(code) === category);
        return codes.length ? [{ category, codes }] : [];
      }),
      missing: codePlanSummary(stage).missing, invalid: stage.codes.length - valid.length,
    };
  });
}

export function builderCodeText(title: string, stages: CodeSheetStage[]) {
  return [`Коды · ${title}`, ...stages.map(stage => {
    const groups = stage.groups.map(({ category, codes }) =>
      [`Класс ${category}`, codes.map(code => `${code.value}${code.isBonus ? " (бонус)" : ""}`).join(", ")].join("\n"));
    const notes = [
      ...(stage.missing ? [`Осталось выпустить: ${stage.missing}`] : []),
      ...(stage.invalid ? [`Есть пустые или повторяющиеся коды: ${stage.invalid}`] : []),
    ];
    return [`${stage.position}. ${stage.title}`, ...notes, ...(groups.length ? groups : ["Готовых кодов пока нет"])].join("\n");
  })].join("\n\n");
}
