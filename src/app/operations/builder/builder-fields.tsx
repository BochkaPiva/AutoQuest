import { AlertCircle, Download, MapPin, MoreHorizontal, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { SelectField } from "@/components/select-field";
import { builderCodeClass, cleanBuilderCode, codeClasses, legacyCodeClasses, defaultStageCompletion, maxStageHints, type BuilderCode, type BuilderHint, type BuilderMediaAsset, type BuilderPayload, type BuilderStage, type StageCompletion } from "@/lib/game-builder";
import type { GameMediaSlot } from "@/lib/game-media";
import { maxRiddleAnswerLength, maxRiddleVariants } from "@/lib/game-riddle";
import { BuilderMedia } from "./builder-media";
import { FieldHint, type AnnouncementStep, type StageTab } from "./builder-flow";

export function AnnouncementFields({ step, payload, update, city, timeZone, draft, readOnly, setUploadBusy, setUploadError }: {
  step: AnnouncementStep; payload: BuilderPayload; update: (patch: Partial<BuilderPayload>) => void; city: string; timeZone: string;
  draft: string; readOnly: boolean;
  setUploadBusy: (key: string, active: boolean) => void; setUploadError: (key: string, active: boolean) => void;
}) {
  const [cutoffExpanded, setCutoffExpanded] = useState(false);
  const customCutoff = cutoffExpanded || payload.startsAt !== payload.registrationClosesAt;
  return <>
    <div className="builder-fields builder-flow-body" hidden={step !== "details"}>
      <label className="builder-field">Название игры
        <input id="title" value={payload.title} maxLength={100} placeholder="Например, Последний сигнал"
          onChange={event => update({ title: event.target.value })} />
      </label>
      <label className="builder-field">Описание для афиши
        <textarea id="summary" value={payload.summary} maxLength={2000} rows={4} placeholder="Что ждёт экипажи на игре?"
          onChange={event => update({ summary: event.target.value })} />
      </label>
      <label className="builder-field">Территория игры
        <textarea id="territory" value={payload.territory ?? ""} maxLength={400} rows={2} placeholder="Районы города, выезд за город"
          onChange={event => update({ territory: event.target.value })} />
      </label>
      <label className="builder-field">Что взять с собой
        <textarea id="equipment" value={payload.equipment ?? ""} maxLength={1200} rows={3} placeholder="Фонарь, перчатки, запасные батарейки"
          onChange={event => update({ equipment: event.target.value })} />
      </label>
    </div>
    <div className="builder-fields builder-flow-body" hidden={step !== "intro"}>
      <label className="builder-field">Текст вступления
        <textarea id="intro" value={payload.intro ?? ""} maxLength={2500} rows={4}
          placeholder="Что экипаж узнаёт в первую минуту игры?"
          onChange={event => update({ intro: event.target.value })} />
      </label>
      <BuilderMedia draft={draft} stage={draft} slot="intro" asset={payload.introMedia} readOnly={readOnly}
        change={(_, introMedia) => update({ introMedia })} setBusy={setUploadBusy} setFailed={setUploadError} />
    </div>
    <div className="builder-fields builder-flow-body" hidden={step !== "schedule"}>
      <p className="builder-schedule-place"><MapPin size={16} aria-hidden="true" /><strong>{city}</strong><span>{timeZone}</span></p>
      <div className="builder-grid-two builder-schedule-grid">
        <label className="builder-field">Начало игры
          <input id="startsAt" type="datetime-local" value={payload.startsAt} onChange={event => {
            const startsAt = event.target.value;
            update(customCutoff ? { startsAt } : { startsAt, registrationClosesAt: startsAt });
          }} />
        </label>
        <label className="builder-field">Длительность, мин
          <input id="durationMinutes" type="number" min={1} max={1440} value={payload.durationMinutes || ""}
            onChange={event => update({ durationMinutes: Number(event.target.value) })} />
        </label>
      </div>
      <div className="builder-field">
        <label htmlFor="meetingPoint">Точка сбора</label>
        <input id="meetingPoint" value={payload.meetingPoint} maxLength={220} placeholder="Например, парковка у центрального входа"
          onChange={event => update({ meetingPoint: event.target.value })} />
        <FieldHint label="Что писать в точке сбора?">Укажи адрес или ориентир, по которому экипаж найдёт место встречи. Этот текст появится в анонсе.</FieldHint>
      </div>
      <div className="builder-condition">
        <label className="builder-check">
          <input type="checkbox" checked={customCutoff} onChange={event => {
            setCutoffExpanded(event.target.checked);
            if (!event.target.checked) update({ registrationClosesAt: payload.startsAt });
          }} />
          Закрыть заявки до старта
        </label>
        {customCutoff && <label className="builder-field">Когда закрыть заявки
          <input id="registrationClosesAt" type="datetime-local" value={payload.registrationClosesAt}
            max={payload.startsAt || undefined}
            onChange={event => update({ registrationClosesAt: event.target.value })} />
        </label>}
        <FieldHint label="Когда закрывается регистрация?">По умолчанию экипажи могут подать заявку до старта. Укажи более раннее время, если нужен запас для проверки составов.</FieldHint>
      </div>
    </div>
    <div className="builder-fields builder-flow-body" hidden={step !== "options"}>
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
      <div className="builder-condition">
        <label className="builder-check">
          <input type="checkbox" checked={payload.ranked} onChange={event => update({ ranked: event.target.checked })} />
          Зачётная игра
        </label>
        <FieldHint label="Что значит «зачётная»?">После утверждения результатов очки за игру учитываются в рейтинге сезона.</FieldHint>
      </div>
      <div className="builder-condition">
        <label className="builder-check">
          <input type="checkbox" checked={payload.lateBonuses ?? false} onChange={event => update({ lateBonuses: event.target.checked })} />
          Принимать бонусы с пройденных этапов до конца игры
        </label>
        <FieldHint label="Как принимаются бонусы?">Экипаж может ввести бонусный код с уже открытого этапа, пока игра продолжается.</FieldHint>
      </div>
    </div>
  </>;
}

export function CodeChecklist({ stages, id, label }: { stages: BuilderStage[]; id: string; label: string }) {
  const lines = stages.flatMap((stage, index) => {
    const groups = [...codeClasses, ...legacyCodeClasses].flatMap(difficulty => {
      const codes = stage.codes.filter(code => builderCodeClass(code) === difficulty && /^[A-Z0-9]{5}$/.test(code.value));
      return codes.length ? [`Класс ${difficulty}`, ...codes.map(code =>
        `[ ] ${code.value}${code.isBonus ? " · бонус" : ""}`), ""] : [];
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

export function StageFields({ stage, tab, update, generate, draft, readOnly, changeMedia, changeHintMedia, setUploadBusy, setUploadError, duplicates }: {
  stage: BuilderStage; tab: StageTab; update: (patch: Partial<BuilderStage>) => void;
  generate: (quantities: Partial<Record<BuilderCode["difficulty"], number>>) => BuilderCode[];
  draft: string; readOnly: boolean; changeMedia: (slot: GameMediaSlot, value?: BuilderMediaAsset) => void;
  changeHintMedia: (id: string, asset?: BuilderMediaAsset) => void;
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
    <section className="builder-fields builder-flow-body" hidden={tab !== "task"}>
      <label className="builder-field">Название этапа
        <input id={`${stage.id}-stage-title`} value={stage.title} maxLength={100} onChange={event => update({ title: event.target.value })} />
      </label>
      <label className="builder-field">Условие для экипажа
        <textarea id={`${stage.id}-stage-task`} value={stage.task} rows={4} maxLength={2500} onChange={event => update({ task: event.target.value })} />
      </label>
      <BuilderMedia {...mediaProps} slot="task" asset={stage.media?.task} />
    </section>
    <section hidden={tab !== "point"} className="builder-flow-body">
      <div className="builder-fields">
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
        <div className="builder-grid-two">
          <label className="builder-field">Ссылка на 2ГИС
            <input type="url" value={stage.gisUrl ?? ""} maxLength={2000} onChange={event => update({ gisUrl: event.target.value })} />
          </label>
          <label className="builder-field">Ссылка на Яндекс Карты
            <input type="url" value={stage.yandexUrl ?? ""} maxLength={2000} onChange={event => update({ yandexUrl: event.target.value })} />
          </label>
        </div>
        <FieldHint label="Как игроки увидят карту?">Укажи название и координаты точки. Кнопки 2ГИС и Яндекс Карт появятся для тех ссылок, которые ты добавишь.</FieldHint>
        <label className="builder-check"><input type="checkbox" checked={gated}
          onChange={event => update(event.target.checked ? { answers: [""] }
            : { riddle: "", answers: [], reviewSolution: undefined, media: { ...stage.media, riddle: undefined },
              hints: stage.hints?.map(hint => ({ ...hint, phase: "search" })) })} />Открыть после загадки</label>
        {gated && <>
          <label className="builder-field">Загадка<textarea value={stage.riddle} maxLength={1500} rows={3}
            onChange={event => update({ riddle: event.target.value })} /></label>
          <BuilderMedia {...mediaProps} slot="riddle" asset={stage.media?.riddle} />
          <RiddleAnswers stage={stage} update={update} readOnly={readOnly} />
          <label className="builder-field">Разбор для коменданта
            <textarea id={`${stage.id}-stage-solution`} rows={4} maxLength={2500} value={stage.reviewSolution ?? ""}
              onChange={event => update({ reviewSolution: event.target.value })} />
          </label>
          <FieldHint label="Кто увидит разбор?">Разбор нужен для согласования маршрута. Добавь ход решения, источники и пояснения к альтернативным ответам. В игре этот текст скрыт.</FieldHint>
        </>}
      </div>
    </section>
    <section hidden={tab !== "codes"} className="builder-flow-body" aria-label="Коды">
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
      <FieldHint label="Что такое классы кодов?">
        A — баллонный, B — отмеченный маркерный, G — требует усилия, E — повышенной сложности, N — немеченый маркерный, ABG — нестандартный или составной.
      </FieldHint>
      <div className="builder-codes" id={`${stage.id}-stage-codes`} tabIndex={-1}>
        {stage.codes.map((code, index) => <div className="builder-code-row" key={index}>
          <button type="button" className="builder-code-summary" aria-expanded={editing === index}
            onClick={() => setEditing(editing === index ? undefined : index)}>
            <span><strong>{code.value || "Новый код"}</strong><small>Класс {builderCodeClass(code)}</small></span>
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
          <SelectField className="builder-field" ariaLabel={`Класс кода ${index + 1}`} value={builderCodeClass(code)}
            onValueChange={value => changeCode(index, { difficulty: value as BuilderCode["difficulty"], camouflaged: false })}
            options={[...codeClasses.map(value => ({ value, label: value })), ...legacyCodeClasses
              .filter(value => value === builderCodeClass(code)).map(value => ({ value, label: `${value} · старый класс` }))]} />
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
    <section hidden={tab !== "completion"} className="builder-flow-body" aria-label="Сдача">
      <StageCompletionFields stage={stage} update={update} />
    </section>
    <section hidden={tab !== "hint"} className="builder-flow-body" aria-label="Подсказки">
      {stage.hints === undefined && (stage.hint || stage.media?.hint) ? <div className="builder-fields">
        <label className="builder-field">Текст подсказки
          <textarea value={stage.hint} rows={3} maxLength={1200} onChange={event => update({ hint: event.target.value })} />
        </label>
        <label className="builder-field">Открыть через, сек
          <input id={`${stage.id}-stage-hint`} type="number" min={0} max={86400} value={stage.hintDelaySeconds}
            onChange={event => update({ hintDelaySeconds: Number(event.target.value) })} />
        </label>
        <BuilderMedia {...mediaProps} slot="hint" asset={stage.media?.hint} />
        {!readOnly && <button className="builder-text" type="button" onClick={() => update({
          hint: "", media: { ...stage.media, hint: undefined },
          hints: [{ id: stage.id, phase: gated ? "riddle" : "search", text: stage.hint,
            delaySeconds: stage.hintDelaySeconds, media: stage.media?.hint }],
        })}>Настроить несколько подсказок</button>}
      </div> : <div className="builder-fields" id={`${stage.id}-stage-hint`} tabIndex={-1}>
        {(stage.hints ?? []).map((hint, index) => {
          function patch(fields: Partial<BuilderHint>) {
            update({ hints: stage.hints?.map(item => item.id === hint.id ? { ...item, ...fields } : item) });
          }
          const key = `${stage.id}/hint/${hint.id}`;
          return <div className="builder-fields builder-hint-fields" key={hint.id}>
            <div className="builder-section-row"><h3>Подсказка {index + 1}</h3>
              {!readOnly && <button type="button" className="builder-icon" aria-label={`Удалить подсказку ${index + 1}`}
                onClick={() => {
                  update({ hints: stage.hints?.filter(item => item.id !== hint.id) });
                  setUploadError(key, false);
                  setUploadBusy(key, false);
                }}><Trash2 size={16} aria-hidden="true" /></button>}
            </div>
            <div className="builder-grid-two">
              <SelectField className="builder-field" label="Отсчёт от открытия" value={hint.phase}
                onValueChange={value => patch({ phase: value === "riddle" ? "riddle" : "search" })}
                options={[{ value: "riddle", label: "Загадки", disabled: !gated }, { value: "search", label: "Поиска кодов" }]} />
              <label className="builder-field">Задержка, сек
                <input type="number" min={0} step={1} max={86399} value={hint.delaySeconds}
                  onChange={event => patch({ delaySeconds: Number(event.target.value) })} />
              </label>
            </div>
            <label className="builder-field">Текст подсказки
              <textarea rows={3} maxLength={1200} value={hint.text} onChange={event => patch({ text: event.target.value })} />
            </label>
            <BuilderMedia draft={draft} stage={hint.id} slot="hint" asset={hint.media} readOnly={readOnly}
              change={(_, media) => changeHintMedia(hint.id, media)} jobKey={key}
              setBusy={setUploadBusy} setFailed={setUploadError} />
          </div>;
        })}
        {!readOnly && <button type="button" className="builder-text" disabled={(stage.hints?.length ?? 0) >= maxStageHints}
          onClick={() => update({ hints: [...(stage.hints ?? []),
            { id: crypto.randomUUID(), text: "", phase: gated ? "riddle" : "search", delaySeconds: 30 }] })}>
          <Plus size={16} aria-hidden="true" />Добавить подсказку
        </button>}
      </div>}
    </section>
  </>;
}

function StageCompletionFields({ stage, update }: { stage: BuilderStage; update: (patch: Partial<BuilderStage>) => void }) {
  const required = stage.codes.filter(code => !code.isBonus).length;
  const completion = stage.completion;
  function change(patch: Partial<StageCompletion>) {
    update({ completion: { ...(completion ?? defaultStageCompletion), ...patch } });
  }
  return <section className="builder-fields builder-completion">
    <label className="builder-check">
      <input id={`${stage.id}-stage-completion`} type="checkbox" checked={Boolean(completion)}
        onChange={event => update({ completion: event.target.checked ? { ...defaultStageCompletion } : undefined })} />
      Экипаж подтверждает сдачу
    </label>
    {completion ? <>
      <label className="builder-field">Порог основных кодов
        <input type="number" min={1} max={Math.max(1, required)} step={1} inputMode="numeric"
          placeholder={required ? String(required) : "Все основные коды"} value={completion.threshold ?? ""}
          onChange={event => change({ threshold: event.target.value ? event.target.valueAsNumber : null })} />
      </label>
      <div className="builder-grid-two">
        <label className="builder-field">Доступно сливов
          <input type="number" min={0} max={completion.threshold ?? required} step={1} inputMode="numeric" value={completion.skipLimit}
            onChange={event => change({ skipLimit: Number(event.target.value) })} />
        </label>
        <label className="builder-field">Штраф за слив, мин
          <input type="number" min={completion.skipLimit > 0 ? 1 : 0} max={1440} step={1} inputMode="numeric"
            disabled={!completion.skipLimit} value={completion.skipPenaltyMinutes}
            onChange={event => change({ skipPenaltyMinutes: Number(event.target.value) })} />
        </label>
      </div>
      <label className="builder-field">Можно сдаться через, мин
        <input type="number" min={1} max={1439} step={1} inputMode="numeric" value={completion.surrenderAfterMinutes ?? ""}
          onChange={event => change({ surrenderAfterMinutes: event.target.value ? event.target.valueAsNumber : null })} />
      </label>
      <FieldHint label="Что такое порог, слив и сдача?">Пустой порог означает все основные коды. Слив заменяет один код и добавляет штрафное время. Таймер сдачи идёт с открытия локации. Если поле таймера пустое, кнопка «Сдаться» не появится.</FieldHint>
    </> : <p className="builder-muted">Этап закрывается после последнего основного кода.</p>}
  </section>;
}

function RiddleAnswers({ stage, update, readOnly }: {
  stage: BuilderStage; update: (patch: Partial<BuilderStage>) => void; readOnly: boolean;
}) {
  const answers = stage.answers.length ? stage.answers : [""];
  const id = `${stage.id}-stage-answer`;
  function focusAnswer(index: number) {
    window.requestAnimationFrame(() => document.getElementById(index ? `${id}-${index}` : id)?.focus());
  }
  return <fieldset className="builder-riddle-answers">
    <legend>Допустимые ответы</legend>
    <FieldHint label="Как проверяется ответ?">Подойдёт любой из вариантов. Регистр букв не важен. Пробелы и знаки должны совпасть.</FieldHint>
    {answers.map((answer, index) => <div className="builder-answer-row" key={index}>
      <input id={index ? `${id}-${index}` : id} aria-label={`Вариант ${index + 1}`}
        autoCapitalize="none" autoComplete="off" spellCheck={false} value={answer} maxLength={maxRiddleAnswerLength * 2}
        onChange={event => {
          const value = [...event.target.value].slice(0, maxRiddleAnswerLength).join("");
          update({ answers: answers.map((answer, at) => at === index ? value : answer) });
        }} />
      {!readOnly && answers.length > 1 && <button className="builder-icon" type="button" aria-label={`Удалить вариант ${index + 1}`}
        onClick={() => {
          update({ answers: answers.filter((_, at) => at !== index) });
          focusAnswer(Math.min(index, answers.length - 2));
        }}><Trash2 size={16} aria-hidden="true" /></button>}
    </div>)}
    {!readOnly && <button className="builder-text" type="button" disabled={answers.length >= maxRiddleVariants}
      onClick={() => {
        update({ answers: [...answers, ""] });
        focusAnswer(answers.length);
      }}><Plus size={16} aria-hidden="true" />Добавить вариант</button>}
  </fieldset>;
}

export function BuilderFeedback({ children }: { children: React.ReactNode }) {
  return <p className="builder-feedback" role="alert"><AlertCircle aria-hidden="true" />{children}</p>;
}
