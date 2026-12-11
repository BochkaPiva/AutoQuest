import { unstable_rethrow } from "next/navigation";
import type { BuilderIssue, BuilderStage } from "@/lib/game-builder";
import { checkBuilderDraft, publishBuilderDraft } from "./actions";

type SaveDraft = () => Promise<number | null>;
type ReviewFailure = { error: string; conflict?: boolean };
type CheckResult = { version: number } | { issue: BuilderIssue } | ReviewFailure;

const waitingForSave = "Сначала дождись сохранения маршрута на сервере.";

export async function checkSavedRoute(id: string, save: SaveDraft, stages: readonly BuilderStage[]): Promise<CheckResult> {
  try {
    const version = await save();
    if (version === null) return { error: waitingForSave };
    const result = await checkBuilderDraft(id, version);
    if (result.error === undefined) return { version };
    if (result.field) return { issue: {
      field: result.field,
      message: result.error,
      step: result.position ? stages[result.position - 1]?.id : undefined,
    } };
    return { error: result.error, conflict: result.conflict };
  } catch (reason) {
    unstable_rethrow(reason);
    return { error: "Не удалось проверить маршрут. Проверь связь и повтори." };
  }
}

export async function sendCheckedRoute(id: string, save: SaveDraft, checkedVersion: number): Promise<ReviewFailure | null> {
  try {
    const version = await save();
    if (version === null) return { error: waitingForSave };
    if (version !== checkedVersion) return { error: "Маршрут изменился. Проверь его перед отправкой." };
    const result = await publishBuilderDraft(id, checkedVersion);
    return result.error === undefined ? null : { error: result.error, conflict: result.conflict };
  } catch (reason) {
    unstable_rethrow(reason);
    return { error: "Не удалось отправить маршрут. Проверь связь и повтори." };
  }
}
