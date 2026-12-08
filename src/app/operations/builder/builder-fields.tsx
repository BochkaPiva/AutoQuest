import { AlertCircle, MapPin, Plus, Shuffle, Trash2 } from "lucide-react";
import { cleanBuilderCode, codeClasses, type BuilderCode, type BuilderPayload, type BuilderStage } from "@/lib/game-builder";

export function AnnouncementFields({ payload, update, timeZone }: {
  payload: BuilderPayload; update: (patch: Partial<BuilderPayload>) => void; timeZone: string;
}) {
  return <>
    <h2>Анонс</h2>
    <div className="builder-fields">
      <label className="builder-field">Название игры
        <input id="title" value={payload.title} maxLength={100} onChange={event => update({ title: event.target.value })} />
      </label>
      <label className="builder-field">Описание для афиши
        <textarea value={payload.summary} maxLength={2000} rows={4} onChange={event => update({ summary: event.target.value })} />
      </label>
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
      <div className="builder-grid-three">
        <label className="builder-field">Длительность, мин
          <input id="durationMinutes" type="number" min={1} max={1440} value={payload.durationMinutes || ""}
            onChange={event => update({ durationMinutes: Number(event.target.value) })} />
        </label>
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

export function StageFields({ stage, order, update, generate }: {
  stage: BuilderStage; order: number; update: (patch: Partial<BuilderStage>) => void; generate: () => BuilderCode;
}) {
  const gated = Boolean(stage.riddle || stage.answers.length);
  function changeCode(index: number, patch: Partial<BuilderCode>) {
    update({ codes: stage.codes.map((code, indexAt) => indexAt === index ? { ...code, ...patch } : code) });
  }
  return <>
    <h2>Этап {order}</h2>
    <div className="builder-fields">
      <label className="builder-field">Название
        <input id="stage-title" value={stage.title} maxLength={100} onChange={event => update({ title: event.target.value })} />
      </label>
      <label className="builder-field">Задание для экипажа
        <textarea id="stage-task" value={stage.task} rows={4} maxLength={2500} onChange={event => update({ task: event.target.value })} />
      </label>
    </div>
    <section className="builder-editor-section" aria-labelledby="stage-point-title">
      <h3 id="stage-point-title"><MapPin aria-hidden="true" />Точка</h3>
      <div className="builder-fields">
        <label className="builder-field">Название или адрес точки
          <input id="stage-point" value={stage.pointLabel} maxLength={220} onChange={event => update({ pointLabel: event.target.value })} />
        </label>
        <div className="builder-grid-two">
          <label className="builder-field">Широта
            <input type="number" step="any" min={-90} max={90} inputMode="decimal" value={stage.latitude ?? ""}
              onChange={event => update({ latitude: event.target.value === "" ? null : event.target.valueAsNumber })} />
          </label>
          <label className="builder-field">Долгота
            <input type="number" step="any" min={-180} max={180} inputMode="decimal" value={stage.longitude ?? ""}
              onChange={event => update({ longitude: event.target.value === "" ? null : event.target.valueAsNumber })} />
          </label>
        </div>
        <label className="builder-check"><input type="checkbox" checked={gated}
          onChange={event => update(event.target.checked ? { answers: [""] } : { riddle: "", answers: [] })} />Открыть после загадки</label>
        {gated && <>
          <label className="builder-field">Загадка<textarea value={stage.riddle} maxLength={1500} rows={3}
            onChange={event => update({ riddle: event.target.value })} /></label>
          <label className="builder-field">Допустимые ответы, по одному в строке
            <textarea id="stage-answer" value={stage.answers.join("\n")} maxLength={1209} rows={3}
              onChange={event => update({ answers: event.target.value.split("\n").slice(0, 10).map(answer => answer.slice(0, 120)) })} />
          </label>
        </>}
      </div>
    </section>
    <section className="builder-editor-section" aria-labelledby="stage-codes-title">
      <div className="builder-section-row">
        <h3 id="stage-codes-title" tabIndex={-1}>Коды</h3>
        <span className="builder-muted">{stage.codes.filter(code => !code.isBonus).length} обязательных</span>
      </div>
      <div className="builder-codes" id="stage-codes" tabIndex={-1}>
        {stage.codes.map((code, index) => <div className="builder-code" key={index}>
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
            onClick={() => update({ codes: stage.codes.filter((_, position) => position !== index) })}><Trash2 aria-hidden="true" /></button>
        </div>)}
      </div>
      <div className="builder-actions">
        <button className="builder-secondary" type="button" disabled={stage.codes.length >= 100} onClick={() => update({
          codes: [...stage.codes, { value: "", difficulty: "A", isBonus: false, camouflaged: false }],
        })}><Plus aria-hidden="true" />Добавить код</button>
        <button className="builder-secondary" type="button" disabled={stage.codes.length >= 100}
          onClick={() => update({ codes: [...stage.codes, generate()] })}><Shuffle aria-hidden="true" />Сгенерировать</button>
      </div>
    </section>
    <section className="builder-editor-section" aria-labelledby="stage-hint-title">
      <h3 id="stage-hint-title">Подсказка</h3>
      <div className="builder-fields">
        <label className="builder-field">Текст
          <textarea id="stage-hint" value={stage.hint} rows={3} maxLength={1200} onChange={event => update({ hint: event.target.value })} />
        </label>
        {stage.hint.trim() && <label className="builder-field">Открывать через, сек
          <input type="number" min={0} max={86400} value={stage.hintDelaySeconds}
            onChange={event => update({ hintDelaySeconds: Number(event.target.value) })} />
        </label>}
      </div>
    </section>
  </>;
}

export function BuilderFeedback({ children }: { children: React.ReactNode }) {
  return <p className="builder-feedback" role="alert"><AlertCircle aria-hidden="true" />{children}</p>;
}
