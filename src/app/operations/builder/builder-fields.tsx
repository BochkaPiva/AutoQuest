import Image from "next/image";
import { ChannelEditor } from "./channel-editor";
import { gameCover, gameCovers } from "@/lib/game-covers";
import { Check, AlertCircle, ListChecks, MapPin, MoreHorizontal, Plus, Trash2 } from "lucide-react";
import { useMemo, useState, type ComponentProps } from "react";
import { SelectField } from "@/components/select-field";
import { isGameCode } from "@/lib/game-code";
import { builderCodeClass, cleanBuilderCode, codeClasses, legacyCodeClasses, defaultStageCompletion, gameFormatLabels, sprintDuration, maxStageCodes, maxStageHints, stageCompletionLimits, surrenderPenalty, type BuilderCode, type BuilderHint, type BuilderMediaAsset, type BuilderPayload, type BuilderStage, type StageCompletion } from "@/lib/game-builder";
import { codePlanSummary } from "@/lib/builder-code-plan";
import type { GameMediaSlot } from "@/lib/game-media";
import type { LinkedGame } from "@/lib/game-registration";
import { GameKindField } from "./game-kind-field";
import { timeOnRoute } from "@/lib/game-results";
import { maxRiddleAnswerLength, maxRiddleVariants } from "@/lib/game-riddle";
import { BuilderMedia } from "./builder-media";
import { FieldHint, type AnnouncementStep, type StageTab } from "./builder-flow";

function WholeNumberField({ value, onValue, emptyAs = null, ...props }:
  Omit<ComponentProps<"input">, "type" | "value" | "onChange" | "inputMode" | "step"> & {
    value: number | null;
    emptyAs?: 0 | null;
    onValue: (value: number | null) => void;
  }) {
  const [cleared, setCleared] = useState(false);
  return <input {...props} type="number" step={1} inputMode="numeric"
    value={cleared && value === emptyAs ? "" : value === null ? "" : String(value)}
    onBlur={() => setCleared(false)} onChange={event => {
      const input = event.currentTarget;
      if (input.validity.badInput) return;
      if (input.value === "") {
        setCleared(true);
        onValue(emptyAs);
      } else if (Number.isSafeInteger(input.valueAsNumber)) {
        const number = input.valueAsNumber;
        if (input.value !== String(number)) input.value = String(number);
        setCleared(false);
        onValue(number);
      }
    }} />;
}

export function AnnouncementFields({ step, payload, update, city, timeZone, draft, linkOptions = [], publishedLinks, readOnly, setUploadBusy, setUploadError }: {
  step: AnnouncementStep; payload: BuilderPayload; update: (patch: Partial<BuilderPayload>) => void; city: string; timeZone: string;
  draft: string; linkOptions?: LinkedGame[]; publishedLinks?: LinkedGame[]; readOnly: boolean;
  setUploadBusy: (key: string, active: boolean) => void; setUploadError: (key: string, active: boolean) => void;
}) {
  const [cutoffExpanded, setCutoffExpanded] = useState(false);
  const selectedCover = gameCover(payload);
  const sprint = payload.gameFormat === "sprint";
  const isPrequel = payload.gameKind === "prequel";
  const linkField = isPrequel ? "mainGameId" : "prequelId";
  const link = payload[linkField];
  const missingLink = link && !linkOptions.some(game => game.id === link);
  const options = useMemo(() => {
    const date = new Intl.DateTimeFormat("ru-RU", {
      timeZone, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
    });
    return [
      { value: "none", label: "Без привязки" },
      ...(link && missingLink ? [{ value: link, label: "Игра недоступна", disabled: true }] : []),
      ...linkOptions.map(game => ({ value: game.id, label: `${game.title} · ${date.format(new Date(game.startsAt))}` })),
    ];
  }, [linkOptions, missingLink, link, timeZone]);
  const linkedSchedule = link && !missingLink && options.find(option => option.value === link)?.label;
  const customCutoff = cutoffExpanded || payload.startsAt !== payload.registrationClosesAt;
  return <>
    <div className="builder-fields builder-flow-body" hidden={step !== "details"}>
      <GameKindField value={payload.gameKind} onChange={gameKind => update({ gameKind, mainGameId: undefined, prequelId: undefined })} />
      {publishedLinks ? publishedLinks.map(game => <div key={game.id} className="builder-field">
        <span>{isPrequel ? "Основная игра" : "Приквел"}</span>
        <a href={`/games/${game.id}`} className="builder-text">{game.title}</a>
      </div>) : <div className="builder-field">
        <SelectField key={linkField} id={linkField} label={isPrequel ? "Связать с основной игрой" : "Связать с приквелом"}
          value={link ?? "none"} disabled={readOnly || (!link && !linkOptions.length)}
          onValueChange={id => update({ [linkField]: id === "none" ? undefined : id })} options={options} />
        <small>{missingLink ? "Игра недоступна для привязки. Выбери другую или убери привязку."
          : linkOptions.length ? "После публикации обе игры появятся в одной карточке. Приквел должен стартовать раньше основной игры."
          : isPrequel ? "В городе пока нет предстоящих основных игр на афише. Приквел можно опубликовать отдельно."
          : "В городе пока нет свободных опубликованных приквелов. Приквел можно добавить позже при его создании."}</small>
      </div>}
      <label className="builder-field">Название игры
        <input id="title" value={payload.title} maxLength={100} placeholder="Например, Последний сигнал"
          onChange={event => update({ title: event.target.value })} />
      </label>
      <div className="builder-field">
        <div className="builder-section-row">
          <span>Обложка игры</span>
          {payload.cover ? <button className="builder-text" type="button" onClick={() => update({ cover: undefined })}>Вернуть автовыбор</button>
            : <span className="builder-muted">Автовыбор</span>}
        </div>
        <div className="builder-game-covers" role="group" aria-label="Обложка игры">
          {gameCovers.map(item => <button key={item.id} type="button" aria-label={item.label}
            aria-pressed={selectedCover.id === item.id} onClick={() => update({ cover: item.id })}>
            <Image src={item.src} alt="" fill sizes="(max-width: 700px) 30vw, 160px" />
            {selectedCover.id === item.id && <Check aria-hidden="true" />}
          </button>)}
        </div>
      </div>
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
      <div className="builder-field">
        <SelectField id="gameFormat" label="Формат игры" disabled={readOnly} value={payload.gameFormat ?? "classic"}
          options={Object.entries(gameFormatLabels).map(([value, label]) => ({ value, label }))}
          onValueChange={value => update({ gameFormat: value === "sprint" ? "sprint" : "classic" })} />
        <small>{sprint ? "Короткий маршрут на 30–90 минут." : "Линейный маршрут до 24 часов."}</small>
      </div>
      <div className="builder-grid-two builder-schedule-grid">
        <label className="builder-field">Начало игры
          <input id="startsAt" type="datetime-local" value={payload.startsAt} onChange={event => {
            const startsAt = event.target.value;
            update(customCutoff ? { startsAt } : { startsAt, registrationClosesAt: startsAt });
          }} />
        </label>
        <label className="builder-field">Длительность, мин
          <WholeNumberField id="durationMinutes" min={sprint ? sprintDuration.min : 1} max={sprint ? sprintDuration.max : 1440} value={payload.durationMinutes || null}
            onValue={value => update({ durationMinutes: value ?? 0 })} />
        </label>
      </div>
      {sprint && (payload.durationMinutes < sprintDuration.min || payload.durationMinutes > sprintDuration.max) &&
        <p className="builder-code-error" role="status">Для спринта укажи от 30 до 90 минут.</p>}
      {linkedSchedule && <p className="builder-muted">
        {isPrequel ? "Назначь старт до основной игры" : "Назначь старт после приквела"} · {linkedSchedule}
      </p>}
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
          <WholeNumberField id="minPlayers" min={1} max={20} value={payload.minPlayers || null}
            onValue={value => update({ minPlayers: value ?? 0 })} />
        </label>
        <label className="builder-field">Игроков до
          <WholeNumberField id="maxPlayers" min={1} max={20} value={payload.maxPlayers || null}
            onValue={value => update({ maxPlayers: value ?? 0 })} />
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

export function StageFields({ stage, tab, storyEditor, update, generate, openCodeSheet, draft, readOnly, changeMedia, changeHintMedia, changeChannelMedia, setUploadBusy, setUploadError, duplicates, signalStage, markSignal }: {
  storyEditor: React.ReactNode;
  changeChannelMedia: (id: string, media?: BuilderMediaAsset) => void;
  signalStage: number; markSignal: (index: number, enabled: boolean) => void;
  stage: BuilderStage; tab: StageTab; update: (patch: Partial<BuilderStage>) => void;
  generate: () => void; openCodeSheet: () => void;
  draft: string; readOnly: boolean; changeMedia: (slot: GameMediaSlot, value?: BuilderMediaAsset) => void;
  changeHintMedia: (id: string, asset?: BuilderMediaAsset) => void;
  setUploadBusy: (key: string, active: boolean) => void;
  setUploadError: (key: string, active: boolean) => void;
  duplicates: Set<string>;
}) {
  const plan = codePlanSummary(stage, readOnly);
  const gated = Boolean(stage.riddle || stage.media?.riddle || stage.answers.length);
  const mediaProps = { draft, stage: stage.id, readOnly, change: changeMedia, setBusy: setUploadBusy, setFailed: setUploadError };
  const [editing, setEditing] = useState<number>();
  function changeCode(index: number, patch: Partial<BuilderCode>) {
    update({ codes: stage.codes.map((code, indexAt) => indexAt === index ? { ...code, ...patch } : code) });
  }
  if (stage.clockGate) return <section className="builder-fields builder-flow-body">
    <label className="builder-field">Название этапа
      <input id={`${stage.id}-stage-title`} value={stage.title} maxLength={100} onChange={event => update({ title: event.target.value })} />
    </label>
    <label className="builder-field">Что увидит экипаж
      <textarea id={`${stage.id}-stage-task`} value={stage.task} rows={3} maxLength={2500} onChange={event => update({ task: event.target.value })} />
    </label>
    <div className="builder-field">
      <label htmlFor={`${stage.id}-stage-clock-answer`}>Код заглушки</label>
      <input id={`${stage.id}-stage-clock-answer`} aria-describedby={`${stage.id}-clock-answer-hint`} value={stage.answers[0] ?? ""}
        autoCapitalize="none" autoComplete="off" spellCheck={false}
        inputMode="numeric" placeholder="3–7 цифр"
        onChange={event => update({ answers: [cleanBuilderCode(event.target.value)] })} />
      <small id={`${stage.id}-clock-answer-hint`}>От 3 до 7 цифр. Нули в начале кода учитываются.</small>
    </div>
  </section>;
  return <>
    <section className="builder-fields builder-flow-body" hidden={tab !== "task"}>
      <label className="builder-field">Название этапа
        <input id={`${stage.id}-stage-title`} value={stage.title} maxLength={100} onChange={event => update({ title: event.target.value })} />
      </label>
      <label className="builder-field">Условие для экипажа
        <textarea id={`${stage.id}-stage-task`} value={stage.task} rows={4} maxLength={2500} onChange={event => update({ task: event.target.value })} />
      </label>
      <BuilderMedia {...mediaProps} slot="task" asset={stage.media?.task} />
      <div id={`${stage.id}-stage-channel`} tabIndex={-1}>
        <ChannelEditor key={stage.id} stage={stage} draft={draft} readOnly={readOnly} update={update}
        changeChannelMedia={changeChannelMedia} setUploadBusy={setUploadBusy} setUploadError={setUploadError} />
      </div>
      {storyEditor}
    </section>
    <section hidden={tab !== "point"} className="builder-flow-body">
      <div className="builder-fields">
        <label className="builder-field">Название или адрес точки
          <input id={`${stage.id}-stage-point`} value={stage.pointLabel} maxLength={220} onChange={event => update({ pointLabel: event.target.value })} />
        </label>
        <div className="builder-grid-two">
          <label className="builder-field">Широта <small>Необязательно</small>
            <input id={`${stage.id}-stage-coordinates`} type="number" step="any" min={-90} max={90} inputMode="decimal" value={stage.latitude ?? ""}
              aria-invalid={stage.latitude !== null && Math.abs(stage.latitude) > 90}
              onChange={event => update({ latitude: event.target.value === "" ? null : event.target.valueAsNumber })} />
          </label>
          <label className="builder-field">Долгота <small>Необязательно</small>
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
        <FieldHint label="Как игроки увидят карту?">Достаточно названия или адреса точки. Добавь ссылки на 2ГИС, Яндекс Карты или обе сразу. Если указываешь координаты, заполни широту и долготу.</FieldHint>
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
      <section className="builder-code-plan" aria-labelledby={`${stage.id}-plan`}>
        <h3 id={`${stage.id}-plan`}>План обязательных кодов</h3>
        <p className="builder-muted">Укажи количество кодов каждого класса. Длина меняется только для новых кодов.</p>
        <SelectField className="builder-field" ariaLabel="Длина новых кодов" value={String(stage.codeLength ?? 5)}
          onValueChange={value => update({ codeLength: Number(value) })}
          options={[3, 4, 5, 6, 7].map(size => ({ value: String(size), label: `Новые коды · ${size} ${size < 5 ? "цифры" : "цифр"}` }))} />
        <div className="builder-code-plan-grid">
          {plan.rows.map(({ category, target, ready, remove }) => <label className="builder-field" key={category}>
            <span>Класс <strong>{category}</strong></span>
            <WholeNumberField aria-label={`План класса ${category}`} min={0} max={maxStageCodes}
              placeholder="0" value={target || null}
              onValue={value => {
                if (value === null || (value >= 0 && value <= maxStageCodes)) {
                  update({ codePlan: { ...stage.codePlan, [category]: value ?? 0 } });
                }
              }} />
            <small>Готово {ready}{remove.length > 0 && <span className="builder-plan-surplus"> · лишних {remove.length}</span>}</small>
          </label>)}
        </div>
        {plan.overLimit && <p className="builder-code-error" role="status">Лимит на этап — {maxStageCodes} кодов вместе с бонусами. Уменьши план.</p>}
        <div className="builder-actions">
          {!readOnly && <button className="builder-primary" type="button" disabled={(!plan.missing && !plan.remove.length) || plan.overLimit}
            onClick={() => { setEditing(undefined); generate(); }}>
            {plan.remove.length ? "Сверить с планом" : `Догенерировать${plan.missing ? ` · ${plan.missing}` : ""}`}
          </button>}
          {!readOnly && <button className="builder-secondary" type="button" onClick={openCodeSheet}>
            <ListChecks aria-hidden="true" />Список кодов</button>}
        </div>
      </section>
      <FieldHint label="Что такое классы кодов?">
        A — баллонный, B — отмеченный маркерный, G — требует усилия, E — повышенной сложности, N — немеченый маркерный, ABG — нестандартный или составной.
      </FieldHint>
      <div className="builder-section-row builder-code-edit-heading">
        <h3>Созданные коды</h3><span className="builder-muted">{stage.codes.length}</span>
      </div>
      <div className="builder-codes" id={`${stage.id}-stage-codes`} tabIndex={-1}>
        {stage.codes.map((code, index) => <div className="builder-code-row" key={index}>
          <button type="button" className="builder-code-summary" aria-expanded={editing === index}
            onClick={() => setEditing(editing === index ? undefined : index)}>
            <span><strong>{code.value || "Новый код"}</strong><small>Класс {builderCodeClass(code)}{code.isShumSignal && " · Пасхалка ШУМа"}</small></span>
            <span className="builder-badge">{code.isBonus ? "Бонус" : "Обяз."}</span>
            <MoreHorizontal size={17} aria-hidden="true" />
          </button>
          {(!isGameCode(code.value, readOnly) || duplicates.has(cleanBuilderCode(code.value))) &&
            <p className="builder-code-error">{!isGameCode(code.value, readOnly) ? "Нужно от 3 до 7 цифр." : "Код уже используется в маршруте."}</p>}
          {editing === index && <div className="builder-code">
          <label className="builder-field"><span className="visually-hidden">Код {index + 1}</span>
            <input value={code.value} inputMode="numeric" placeholder="3–7 цифр" spellCheck={false}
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
          <div className="builder-signal">
            <label className="builder-check">
              <input type="checkbox" checked={Boolean(code.isShumSignal)}
                disabled={!code.isShumSignal && (!isGameCode(code.value, readOnly) || duplicates.has(cleanBuilderCode(code.value)))}
                onChange={event => markSignal(index, event.target.checked)} />
              Пасхалка ШУМа
            </label>
            <p className="builder-muted">{signalStage >= 0 && !code.isShumSignal
              ? `Отметка перейдёт сюда с этапа ${signalStage + 1}.`
              : "Один код на всю игру для медали «ШУМ поймал сигнал»."}</p>
          </div>
          </div>}
        </div>)}
      </div>
      <div className="builder-actions">
        <button className="builder-secondary" type="button" disabled={stage.codes.length >= maxStageCodes} onClick={() => {
          setEditing(stage.codes.length);
          update({ codes: [...stage.codes, { value: "", difficulty: "A", isBonus: false, camouflaged: false }] });
        }}><Plus aria-hidden="true" />Добавить код</button>
      </div>
    </section>
    <section hidden={tab !== "completion"} className="builder-flow-body" aria-label="Сдача">
      <StageCompletionFields stage={stage} update={update} readOnly={readOnly} />
    </section>
    <section hidden={tab !== "hint"} className="builder-flow-body" aria-label="Подсказки">
      {stage.hints === undefined && (stage.hint || stage.media?.hint) ? <div className="builder-fields">
        <label className="builder-field">Текст подсказки
          <textarea value={stage.hint} rows={3} maxLength={1200} onChange={event => update({ hint: event.target.value })} />
        </label>
        <label className="builder-field">Открыть через, сек
          <WholeNumberField id={`${stage.id}-stage-hint`} min={0} max={86400} value={stage.hintDelaySeconds} emptyAs={0}
            onValue={value => update({ hintDelaySeconds: value ?? 0 })} />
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
                <WholeNumberField min={0} max={86399} value={hint.delaySeconds} emptyAs={0}
                  onValue={value => patch({ delaySeconds: value ?? 0 })} />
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

function StageCompletionFields({ stage, update, readOnly }: {
  stage: BuilderStage; update: (patch: Partial<BuilderStage>) => void; readOnly: boolean;
}) {
  const required = stage.codes.filter(code => !code.isBonus).length;
  const completion = stage.completion;
  const { target, valid, maxSkips } = stageCompletionLimits(required, completion?.threshold ?? null);
  const badSkips = Boolean(completion && (completion.skipLimit < 0 || completion.skipLimit > maxSkips));
  function change(patch: Partial<StageCompletion>) {
    update({ completion: { ...(completion ?? defaultStageCompletion), ...patch } });
  }
  return <section className="builder-fields builder-completion">
    <label className="builder-check">
      <input type="checkbox" checked={Boolean(completion)}
        onChange={event => update({ completion: event.target.checked ? { ...defaultStageCompletion } : undefined })} />
      Экипаж подтверждает сдачу
    </label>
    {completion ? <>
      <label className="builder-field">Порог основных кодов
        <WholeNumberField id={`${stage.id}-stage-completion`} min={1} max={Math.max(1, required)}
          placeholder={required ? String(required) : "Все основные коды"} value={completion.threshold}
          aria-invalid={Boolean(required && !valid)} aria-describedby={`${stage.id}-completion-count`}
          onValue={value => change({ threshold: value })} />
        <small id={`${stage.id}-completion-count`}>{required
          ? valid ? `Порог ${target} из ${required} основных кодов.` : `Укажи порог от 1 до ${required}.`
          : "Сначала добавь основные коды."}</small>
      </label>
      <div className="builder-grid-two">
        <label className="builder-field">Доступно сливов
          <WholeNumberField id={`${stage.id}-stage-skips`} min={0} max={maxSkips} value={completion.skipLimit} emptyAs={0}
            aria-invalid={badSkips} aria-describedby={`${stage.id}-skip-limit`}
            onValue={value => change({ skipLimit: value ?? 0 })} />
          <small id={`${stage.id}-skip-limit`} className={badSkips ? "builder-code-error" : undefined}>
            {valid ? `Максимум при этом пороге: ${maxSkips}.` : "Укажи допустимый порог, чтобы рассчитать лимит."}
          </small>
        </label>
        <label className="builder-field">Штраф за слив, мин
          <WholeNumberField id={`${stage.id}-stage-penalty`} min={completion.skipLimit > 0 ? 1 : 0} max={1440}
            disabled={!completion.skipLimit} value={completion.skipPenaltyMinutes} emptyAs={0}
            onValue={value => change({ skipPenaltyMinutes: value ?? 0 })} />
          <small>{completion.skipLimit > 0 && !badSkips
            ? `Штраф за все сливы: ${completion.skipLimit * completion.skipPenaltyMinutes} мин.` : "За каждый использованный слив."}</small>
        </label>
      </div>
      <label className="builder-field">Можно сдаться через, мин
        <WholeNumberField id={`${stage.id}-stage-surrender`} min={1} max={1439} value={completion.surrenderAfterMinutes}
          onValue={value => change({ surrenderAfterMinutes: value })} />
        {!readOnly && valid && Boolean(completion.surrenderAfterMinutes) && <small>
          При сдаче примерно +{timeOnRoute(surrenderPenalty((completion.surrenderAfterMinutes ?? 0) * 60, target, target - 1))} за каждый код до порога. Сливы засчитываются в порог.
        </small>}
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
