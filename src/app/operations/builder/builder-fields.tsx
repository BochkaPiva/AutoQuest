import { AlertCircle, Download, MapPin, MoreHorizontal, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { cleanBuilderCode, codeClasses, type BuilderCode, type BuilderMediaAsset, type BuilderPayload, type BuilderStage } from "@/lib/game-builder";
import type { GameMediaSlot } from "@/lib/game-media";
import { BuilderMedia } from "./builder-media";

export function AnnouncementFields({ payload, update, city, timeZone }: {
  payload: BuilderPayload; update: (patch: Partial<BuilderPayload>) => void; city: string; timeZone: string;
}) {
  return <>
    <div className="builder-fields">
      <label className="builder-field">Название игры
        <input id="title" value={payload.title} maxLength={100} onChange={event => update({ title: event.target.value })} />
      </label>
      <label className="builder-field">Описание для афиши
        <textarea value={payload.summary} maxLength={2000} rows={4} onChange={event => update({ summary: event.target.value })} />
      </label>
      <div className="builder-grid-two">
        <label className="builder-field">Город<input readOnly value={city} /></label>
        <label className="builder-field">Лимит игры, мин
          <input id="durationMinutes" type="number" min={1} max={1440} value={payload.durationMinutes || ""}
            onChange={event => update({ durationMinutes: Number(event.target.value) })} />
        </label>
      </div>
      <div className="builder-grid-two">
        <label className="builder-field">Старт
          <input id="startsAt" type="datetime-local" value={payload.startsAt} onChange={event => update({ startsAt: event.target.value })} />
        </label>
        <label className="builder-field">Закрытие регистрации
          <input id="registrationClosesAt" type="datetime-local" value={payload.registrationClosesAt}
            onChange={event => update({ registrationClosesAt: event.target.value })} />
        </label>
      </div>
      <p className="builder-muted"><span className="visually-hidden">Часовой пояс</span>{timeZone}</p>
      <label className="builder-field">Точка сбора
        <input id="meetingPoint" value={payload.meetingPoint} maxLength={220} onChange={event => update({ meetingPoint: event.target.value })} />
      </label>
      <div className="builder-grid-two">
        <label className="builder-field">Игроков от
          <input id="minPlayers" type="number" min={1} max={20} value={payload.minPlayers || ""}
            onChange={event => update({ minPlayers: Number(event.target.value) })} />
        </label>
        <label className="builder-field">Игроков до
          <input id="maxPlayers" type="number" min={1} max={20} value={payload.maxPlayers || ""}
            onChange={event => update({ maxPlayers: Number(event.target.value) })} />
        </label>
      </div>
      <label className="builder-check">
        <input type="checkbox" checked={payload.ranked} onChange={event => update({ ranked: event.target.checked })} />
        Зачётная игра
      </label>
    </div>
  </>;
}

export type StageTab = "task" | "point" | "codes" | "hint";

export function CodeChecklist({ stages, id, label }: { stages: BuilderStage[]; id: string; label: string }) {
  const lines = stages.flatMap((stage, index) => {
    const groups = codeClasses.flatMap(difficulty => {
      const codes = stage.codes.filter(code => code.difficulty === difficulty && /^[A-Z0-9]{5}$/.test(code.value));
      return codes.length ? [`Класс ${difficulty}`, ...codes.map(code =>
        `[ ] ${code.value}${code.isBonus ? " · бонус" : ""}${code.camouflaged ? " · N" : ""}`), ""] : [];
    });
    return groups.length ? [stages.length === 1 ? stage.title || "Этап" : `Этап ${index + 1} · ${stage.title || "Без названия"}`, "", ...groups] : [];
  });
  return <button className="builder-text" type="button" disabled={!lines.length} onClick={() => {
    const url = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `madzone-коды-${id.slice(0, 8)}.txt`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }}><Download size={16} aria-hidden="true" />{label}</button>;
}

export function StageFields({ stage, tab, update, generate, draft, readOnly, changeMedia, setUploadBusy, setUploadError, duplicates }: {
  stage: BuilderStage; tab: StageTab; update: (patch: Partial<BuilderStage>) => void;
  generate: (quantities: Partial<Record<BuilderCode["difficulty"], number>>) => BuilderCode[];
  draft: string; readOnly: boolean; changeMedia: (slot: GameMediaSlot, value?: BuilderMediaAsset) => void;
  setUploadBusy: (key: string, active: boolean) => void;
  setUploadError: (key: string, active: boolean) => void;
  duplicates: Set<string>;
}) {
  const [quantities, setQuantities] = useState<Partial<Record<BuilderCode["difficulty"], number>>>({});
  const total = codeClasses.reduce((sum, difficulty) => sum + (quantities[difficulty] ?? 0), 0);
  const validQuantities = codeClasses.every(difficulty => {
    const value = quantities[difficulty] ?? 0;
    return Number.isInteger(value) && value >= 0 && value <= 100;
  });
  const available = 100 - stage.codes.length;
  const gated = Boolean(stage.riddle || stage.media?.riddle || stage.answers.length);
  const mediaProps = { draft, stage: stage.id, readOnly, change: changeMedia, setBusy: setUploadBusy, setFailed: setUploadError };
  const [editing, setEditing] = useState<number>();
  function changeCode(index: number, patch: Partial<BuilderCode>) {
    update({ codes: stage.codes.map((code, indexAt) => indexAt === index ? { ...code, ...patch } : code) });
  }
  return <>
    <section className="builder-fields" hidden={tab !== "task"}>
      <label className="builder-field">Название этапа
        <input id={`${stage.id}-stage-title`} value={stage.title} maxLength={100} onChange={event => update({ title: event.target.value })} />
      </label>
      <label className="builder-field">Условие для экипажа
        <textarea id={`${stage.id}-stage-task`} value={stage.task} rows={4} maxLength={2500} onChange={event => update({ task: event.target.value })} />
      </label>
      <BuilderMedia {...mediaProps} slot="task" asset={stage.media?.task} />
    </section>
    <section hidden={tab !== "point"}>
      <div className="builder-fields">
        {gated && <label className="builder-field">Допустимые ответы, по одному в строке
          <textarea className="builder-answers" id={`${stage.id}-stage-answer`} value={stage.answers.join("\n")} maxLength={1209} rows={2}
            onChange={event => update({ answers: event.target.value.split("\n").slice(0, 10).map(answer => answer.slice(0, 120)) })} />
        </label>}
        <label className="builder-field">Название или адрес точки
          <input id={`${stage.id}-stage-point`} value={stage.pointLabel} maxLength={220} onChange={event => update({ pointLabel: event.target.value })} />
        </label>
        <div className="builder-grid-two">
          <label className="builder-field">Широта
            <input type="number" step="any" min={-90} max={90} inputMode="decimal" value={stage.latitude ?? ""}
              aria-invalid={stage.latitude !== null && Math.abs(stage.latitude) > 90}
              onChange={event => update({ latitude: event.target.value === "" ? null : event.target.valueAsNumber })} />
          </label>
          <label className="builder-field">Долгота
            <input type="number" step="any" min={-180} max={180} inputMode="decimal" value={stage.longitude ?? ""}
              aria-invalid={stage.longitude !== null && Math.abs(stage.longitude) > 180}
              onChange={event => update({ longitude: event.target.value === "" ? null : event.target.valueAsNumber })} />
          </label>
        </div>
        {stage.latitude !== null && stage.longitude !== null && Math.abs(stage.latitude) <= 90 && Math.abs(stage.longitude) <= 180 &&
          <p className="builder-point-summary"><MapPin size={17} aria-hidden="true" />
            {stage.latitude.toFixed(6)}, {stage.longitude.toFixed(6)}
          </p>}
        {((stage.latitude !== null && Math.abs(stage.latitude) > 90) || (stage.longitude !== null && Math.abs(stage.longitude) > 180)) &&
          <BuilderFeedback>Широта от −90 до 90, долгота от −180 до 180.</BuilderFeedback>}
        <label className="builder-check"><input type="checkbox" checked={gated}
          onChange={event => update(event.target.checked ? { answers: [""] }
            : { riddle: "", answers: [], media: { ...stage.media, riddle: undefined } })} />Открыть после загадки</label>
        {gated && <>
          <label className="builder-field">Загадка<textarea value={stage.riddle} maxLength={1500} rows={3}
            onChange={event => update({ riddle: event.target.value })} /></label>
          <BuilderMedia {...mediaProps} slot="riddle" asset={stage.media?.riddle} />
        </>}
      </div>
    </section>
    <section hidden={tab !== "codes"} aria-label="Коды">
      <div className="builder-section-row">
        <span className="builder-muted">Обязательных кодов: {stage.codes.filter(code => !code.isBonus).length}</span>
        {!readOnly && <CodeChecklist stages={[stage]} id={stage.id} label="Скачать список" />}
      </div>
      <details className="builder-bulk-codes">
        <summary>Сгенерировать по классам</summary>
        <div className="builder-bulk-quantities">{codeClasses.map(difficulty =>
          <label className="builder-field" key={difficulty}>Класс {difficulty}
            <input type="number" min={0} max={100} step={1} inputMode="numeric" placeholder="0" value={quantities[difficulty] ?? ""}
              onChange={event => setQuantities(current => ({ ...current,
                [difficulty]: event.target.value === "" ? undefined : event.target.valueAsNumber }))} />
          </label>)}</div>
        <button className="builder-secondary" type="button" disabled={!validQuantities || total < 1 || total > available} onClick={() => {
          update({ codes: [...stage.codes, ...generate(quantities)] });
          setQuantities({});
        }}><Plus size={16} aria-hidden="true" />Добавить коды{total > 0 ? ` (${total})` : ""}</button>
        {total > available && <p className="builder-muted">На этап можно добавить ещё {available} кодов.</p>}
      </details>
      <div className="builder-codes" id={`${stage.id}-stage-codes`} tabIndex={-1}>
        {stage.codes.map((code, index) => <div className="builder-code-row" key={index}>
          <button type="button" className="builder-code-summary" aria-expanded={editing === index}
            onClick={() => setEditing(editing === index ? undefined : index)}>
            <span><strong>{code.value || "Новый код"}</strong><small>Класс {code.difficulty} · {code.camouflaged ? "N" : "Обычный"}</small></span>
            <span className="builder-badge">{code.isBonus ? "Бонус" : "Обяз."}</span>
            <MoreHorizontal size={17} aria-hidden="true" />
          </button>
          {(code.value.length !== 5 || duplicates.has(cleanBuilderCode(code.value))) &&
            <p className="builder-code-error">{code.value.length !== 5 ? "Нужно пять латинских букв или цифр." : "Код уже используется в маршруте."}</p>}
          {editing === index && <div className="builder-code">
          <label className="builder-field"><span className="visually-hidden">Код {index + 1}</span>
            <input value={code.value} maxLength={5} inputMode="text" autoCapitalize="characters" spellCheck={false}
              onChange={event => changeCode(index, { value: cleanBuilderCode(event.target.value) })} />
          </label>
          <div className="builder-field">
            <select aria-label={`Класс кода ${index + 1}`} value={code.difficulty} onChange={event => changeCode(index, { difficulty: event.target.value as BuilderCode["difficulty"] })}>
              {codeClasses.map(difficulty => <option key={difficulty}>{difficulty}</option>)}
            </select>
          </div>
          <label className="builder-check">
            <input type="checkbox" checked={code.camouflaged} aria-label={`Маскировка N, код ${index + 1}`}
              onChange={event => changeCode(index, { camouflaged: event.target.checked })} />N
          </label>
          <label className="builder-check">
            <input type="checkbox" checked={code.isBonus} aria-label={`Бонусный, код ${index + 1}`}
              onChange={event => changeCode(index, { isBonus: event.target.checked })} />Бонус
          </label>
          <button type="button" className="builder-icon" aria-label={`Удалить код ${index + 1}`}
            onClick={() => {
              update({ codes: stage.codes.filter((_, position) => position !== index) });
              setEditing(undefined);
            }}><Trash2 aria-hidden="true" /></button>
          </div>}
        </div>)}
      </div>
      <div className="builder-actions">
        <button className="builder-secondary" type="button" disabled={stage.codes.length >= 100} onClick={() => {
          setEditing(stage.codes.length);
          update({ codes: [...stage.codes, { value: "", difficulty: "A", isBonus: false, camouflaged: false }] });
        }}><Plus aria-hidden="true" />Добавить код</button>
      </div>
    </section>
    <section hidden={tab !== "hint"} aria-label="Подсказка">
      <div className="builder-fields">
        <label className="builder-field">Текст подсказки
          <textarea value={stage.hint} rows={3} maxLength={1200} onChange={event => update({ hint: event.target.value })} />
        </label>
        <label className="builder-field">Открыть через, сек
          <input id={`${stage.id}-stage-hint`} type="number" min={0} max={86400} value={stage.hintDelaySeconds}
            onChange={event => update({ hintDelaySeconds: Number(event.target.value) })} />
        </label>
        <BuilderMedia {...mediaProps} slot="hint" asset={stage.media?.hint} />
      </div>
    </section>
  </>;
}

export function BuilderFeedback({ children }: { children: React.ReactNode }) {
  return <p className="builder-feedback" role="alert"><AlertCircle aria-hidden="true" />{children}</p>;
}
