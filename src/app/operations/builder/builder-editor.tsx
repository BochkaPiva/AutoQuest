"use client";

import Link from "next/link";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, ChevronDown, Eye, GripVertical, MapPin, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { cleanBuilderCode, emptyBuilderPayload, generateBuilderCode, newBuilderStage, validateBuilder,
  type BuilderCity, type BuilderCode, type BuilderDraft, type BuilderIssue, type BuilderPayload, type BuilderStage } from "@/lib/game-builder";
import { publishBuilderDraft, saveBuilderDraft } from "./actions";
import { AnnouncementFields, BuilderFeedback, StageFields } from "./builder-fields";

type Panel = "announcement" | "route" | "stage" | "preview";
type Backup = { version: number; value: BuilderPayload };

function riddleAnswer(value: string) {
  return value.trim().toLocaleLowerCase("ru").replace(/ё/g, "е").replace(/\s+/g, " ");
}

function DraftPreview({ stage }: { stage?: BuilderStage }) {
  const [unlocked, setUnlocked] = useState(!stage?.riddle.trim());
  const [found, setFound] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [feedback, setFeedback] = useState("");
  if (!stage) return <p className="builder-muted">Выбери этап для предпросмотра.</p>;
  const required = stage.codes.filter(code => !code.isBonus && code.value.length === 5);
  const progress = required.filter(code => found.includes(cleanBuilderCode(code.value))).length;
  const complete = required.length > 0 && progress === required.length;
  return <section className="builder-preview-stage" aria-label="Что видит игрок">
    <h3>{stage.title || "Этап без названия"}</h3>
    {!unlocked ? <p>{stage.riddle}</p> : <>
      {stage.pointLabel && <p className="builder-preview-point"><MapPin aria-hidden="true" />{stage.pointLabel}</p>}
      <p>{stage.task || "Задание ещё пустое."}</p>
      <p className="builder-preview-count">{progress} / {required.length} обязательных</p>
    </>}
    {complete ? <p className="builder-success"><Check aria-hidden="true" />Этап пройден</p>
      : <form onSubmit={event => {
        event.preventDefault();
        if (!unlocked) {
          if (!stage.answers.some(answer => riddleAnswer(answer) && riddleAnswer(answer) === riddleAnswer(input))) setFeedback("Ответ не подходит.");
          else { setUnlocked(true); setInput(""); setFeedback("Точка открыта."); }
          return;
        }
        const code = cleanBuilderCode(input);
        if (code.length !== 5 || !stage.codes.some(candidate => cleanBuilderCode(candidate.value) === code)) setFeedback("Код не подходит.");
        else if (found.includes(code)) setFeedback("Этот код уже засчитан.");
        else { setFound([...found, code]); setInput(""); setFeedback("Код принят."); }
      }}>
        <label className="builder-field">{unlocked ? "Код" : "Ответ"}
          <input value={input} onChange={event => setInput(event.target.value)} />
        </label>
        <button type="submit" className="builder-secondary">Проверить</button>
        <p className="builder-muted" role="status">{feedback}</p>
      </form>}
  </section>;
}

export function BuilderEditor({ scenario, city }: { scenario: BuilderDraft; city: BuilderCity }) {
  const initial = { ...emptyBuilderPayload, ...(scenario.payload ?? {}) };
  const [payload, setPayload] = useState(initial);
  const [saved, setSaved] = useState(() => JSON.stringify(initial));
  const [version, setVersion] = useState(scenario.version);
  const [gameId, setGameId] = useState(scenario.gameId);
  const [panel, setPanel] = useState<Panel>("announcement");
  const [selected, setSelected] = useState<string>();
  const [dragged, setDragged] = useState<string>();
  const [ready, setReady] = useState(false);
  const [backup, setBackup] = useState<Backup>();
  const [issues, setIssues] = useState<BuilderIssue[]>([]);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [pending, startTransition] = useTransition();
  const publication = useRef<HTMLDialogElement>(null);
  const storageKey = `madzone-builder/${scenario.id}`;
  const serialized = JSON.stringify(payload);
  const readOnly = scenario.status === "published" || Boolean(gameId);
  const dirty = !readOnly && serialized !== saved;
  const stage = payload.stages.find(candidate => candidate.id === selected);
  const stagePosition = stage ? payload.stages.indexOf(stage) : -1;
  const previewStage = stage ?? payload.stages[0];
  const previewKey = previewStage ? JSON.stringify(previewStage) : "empty";

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const local = JSON.parse(sessionStorage.getItem(storageKey) ?? "null") as Backup | null;
        if (!readOnly && local?.value && Array.isArray(local.value.stages)) {
          if (local.version === scenario.version) setPayload(local.value);
          else setBackup(local);
        }
      } catch {}
      setReady(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [storageKey, readOnly, scenario.version]);

  useEffect(() => {
    if (!ready || !dirty) return;
    try { sessionStorage.setItem(storageKey, JSON.stringify({ version, value: payload })); } catch {}
  }, [dirty, payload, ready, storageKey, version]);

  function clearBackup() {
    try { sessionStorage.removeItem(storageKey); } catch {}
    setBackup(undefined);
  }

  function update(patch: Partial<BuilderPayload>) {
    setPayload(value => ({ ...value, ...patch }));
    setIssues([]);
  }

  function updateStage(patch: Partial<BuilderStage>) {
    update({ stages: payload.stages.map(value => value.id === stage?.id ? { ...value, ...patch } : value) });
  }

  function openStage(id: string) {
    setSelected(id);
    setPanel("stage");
    if (matchMedia("(max-width: 899px)").matches) window.scrollTo({ top: 0, behavior: "instant" });
  }

  function newCode() {
    const taken = new Set(payload.stages.flatMap(value => value.codes).map(code => cleanBuilderCode(code.value)));
    return { value: generateBuilderCode(taken), difficulty: "A", isBonus: false, camouflaged: false } satisfies BuilderCode;
  }

  function addStage(withRiddle: boolean) {
    if (payload.stages.length >= 99) return;
    const value = newBuilderStage();
    value.title = withRiddle ? "Локация" : "Остановка";
    value.answers = withRiddle ? [""] : [];
    if (!withRiddle) {
      const taken = new Set(payload.stages.flatMap(item => item.codes).map(code => cleanBuilderCode(code.value)));
      for (let index = 0; index < 3; index += 1) {
        const code = generateBuilderCode(taken);
        taken.add(code);
        value.codes.push({ value: code, difficulty: "A", isBonus: false, camouflaged: false });
      }
    }
    update({ stages: [...payload.stages, value] });
    openStage(value.id);
  }

  function moveStage(id: string, delta: number) {
    if (readOnly || pending) return;
    const stages = [...payload.stages];
    const current = stages.findIndex(value => value.id === id);
    const target = current + delta;
    if (current < 0 || target < 0 || target >= stages.length || target === current) return;
    const [item] = stages.splice(current, 1);
    stages.splice(target, 0, item);
    update({ stages });
    setAnnouncement(`Этап ${item.title || current + 1} перемещён на позицию ${target + 1}.`);
  }

  function removeStage() {
    if (!stage || !window.confirm(`Удалить этап «${stage.title || stagePosition + 1}» из черновика?`)) return;
    update({ stages: payload.stages.filter(value => value.id !== stage.id) });
    setSelected(undefined);
    setPanel("route");
  }

  function focusIssue(issue: BuilderIssue) {
    if (issue.step) openStage(issue.step);
    else setPanel(issue.field === "stages" ? "route" : "announcement");
    requestAnimationFrame(() => {
      const target = document.getElementById(issue.field);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "nearest", behavior: "instant" });
    });
  }

  function checkRoute() {
    const problems = validateBuilder(payload);
    setIssues(problems);
    setAnnouncement(problems.length ? "Проверь поля перед публикацией." : "Маршрут прошёл проверку.");
    if (problems.length) focusIssue(problems[0]);
    return problems.length === 0;
  }

  function change(publish: boolean) {
    setError("");
    setConflict(false);
    setAnnouncement("");
    startTransition(async () => {
      try {
        let currentVersion = version;
        if (dirty) {
          const result = await saveBuilderDraft(scenario.id, version, payload);
          if (result.error !== undefined) {
            setError(result.error);
            setConflict(result.conflict ?? false);
            return;
          }
          currentVersion = result.version;
          setVersion(currentVersion);
          setSaved(serialized);
          clearBackup();
          setAnnouncement("Черновик сохранён.");
        }
        if (publish) {
          const result = await publishBuilderDraft(scenario.id, currentVersion);
          if (result.error !== undefined) {
            setError(result.error);
            setConflict(result.conflict ?? false);
            return;
          }
          setGameId(result.gameId);
          setAnnouncement("Игра опубликована в афише.");
        }
      } catch (reason) {
        unstable_rethrow(reason);
        setError("Связь пропала. Черновик сохранён в этой вкладке.");
      }
    });
  }

  return <>
    <header className="builder-title">
      <div><p className="builder-muted">{city.name}</p><h1>{payload.title.trim() || "Игра без названия"}</h1></div>
      <span className="builder-state" data-published={readOnly}>{readOnly ? "Опубликована" : pending ? "Сохраняем…" : dirty ? "Есть правки" : "Черновик"}</span>
    </header>
    <p className="visually-hidden" role="status">{announcement}</p>
    {error && <BuilderFeedback>{error} {conflict && <button className="builder-text" type="button" onClick={() => location.reload()}>Открыть свежую версию</button>}</BuilderFeedback>}
    {backup && <div className="builder-recovery">
      <p>В этой вкладке есть правки к предыдущей версии.</p>
      <button type="button" className="builder-secondary" onClick={() => { setPayload(backup.value); setBackup(undefined); }}>Восстановить мой текст</button>
      <button type="button" className="builder-text" onClick={clearBackup}>Оставить текущую версию</button>
    </div>}
    <nav className="builder-tabs" aria-label="Разделы черновика">
      <button type="button" aria-pressed={panel === "announcement"} onClick={() => setPanel("announcement")}>Анонс</button>
      <button type="button" aria-pressed={panel === "route" || panel === "stage"} onClick={() => {
        if (matchMedia("(min-width: 900px)").matches && previewStage) openStage(previewStage.id);
        else setPanel("route");
      }}>Маршрут <span>{payload.stages.length}</span></button>
      <button type="button" aria-pressed={panel === "preview"} onClick={() => setPanel("preview")}><Eye aria-hidden="true" />Предпросмотр</button>
    </nav>
    <div className="builder-workspace" data-panel={panel}>
      <aside className="builder-sidebar" aria-labelledby="builder-stage-list">
        <h2 id="builder-stage-list">Этапы</h2>
        <ol className="builder-stage-list" id="stages" tabIndex={-1}>
          {payload.stages.map((value, index) => <li key={value.id} data-selected={stage?.id === value.id && panel === "stage"}
            draggable={!readOnly && !pending} onDragStart={event => {
              event.dataTransfer.setData("text/plain", value.id);
              event.dataTransfer.effectAllowed = "move";
              setDragged(value.id);
            }} onDragEnd={() => setDragged(undefined)} onDragOver={event => {
              if (!readOnly && dragged) { event.preventDefault(); event.dataTransfer.dropEffect = "move"; }
            }} onDrop={event => {
              event.preventDefault();
              if (!dragged) return;
              moveStage(dragged, index - payload.stages.findIndex(item => item.id === dragged));
              setDragged(undefined);
            }}>
            {!readOnly && <GripVertical className="builder-grip" aria-hidden="true" />}
            <button type="button" className="builder-stage-open" onClick={() => openStage(value.id)}
              aria-current={stage?.id === value.id && panel === "stage" ? "step" : undefined}>
              <span>{String(index + 1).padStart(2, "0")}</span><strong>{value.title || "Без названия"}</strong>
            </button>
            {!readOnly && <div className="builder-stage-order">
              <button type="button" className="builder-icon" aria-label={`Поднять этап ${index + 1}`}
                disabled={pending || index === 0} onClick={() => moveStage(value.id, -1)}><ArrowUp aria-hidden="true" /></button>
              <button type="button" className="builder-icon" aria-label={`Опустить этап ${index + 1}`}
                disabled={pending || index === payload.stages.length - 1} onClick={() => moveStage(value.id, 1)}><ArrowDown aria-hidden="true" /></button>
            </div>}
          </li>)}
        </ol>
        {!readOnly && <details className="builder-add">
          <summary className="builder-secondary"><Plus aria-hidden="true" />Добавить этап<ChevronDown aria-hidden="true" /></summary>
          <button type="button" disabled={pending || payload.stages.length >= 99} onClick={() => addStage(false)}>Короткая остановка</button>
          <button type="button" disabled={pending || payload.stages.length >= 99} onClick={() => addStage(true)}>Локация с загадкой</button>
        </details>}
      </aside>
      <div className="builder-content">
        {panel === "stage" && <button type="button" className="builder-back builder-route-back" onClick={() => setPanel("route")}><ArrowLeft aria-hidden="true" />К этапам</button>}
        <fieldset className="builder-fields-box" disabled={readOnly || pending}>
          {panel === "announcement" && <AnnouncementFields payload={payload} update={update} timeZone={city.timeZone} />}
          {panel === "stage" && stage && <>
            <StageFields stage={stage} order={stagePosition + 1} update={updateStage} generate={newCode} />
            {!readOnly && <button type="button" className="builder-danger" onClick={removeStage}><Trash2 aria-hidden="true" />Удалить этап</button>}
          </>}
        </fieldset>
      </div>
      <aside className="builder-preview">
        <h2>Предпросмотр</h2>
        {payload.stages.length > 1 && <label className="builder-field">
          Этап<select value={previewStage?.id ?? ""} onChange={event => setSelected(event.target.value)}>
            {payload.stages.map((value, index) => <option key={value.id} value={value.id}>{index + 1}. {value.title || "Без названия"}</option>)}
          </select>
        </label>}
        <DraftPreview key={previewKey} stage={previewStage} />
      </aside>
    </div>
    {issues.length > 0 && <ul className="builder-issues" aria-label="Правки перед публикацией">
      {issues.map((issue, index) => <li key={index}><button type="button" onClick={() => focusIssue(issue)}>{issue.message}<ArrowRight aria-hidden="true" /></button></li>)}
    </ul>}
    <div className="builder-dock">
      {readOnly && gameId ? <>
        <Link className="builder-secondary" href={`/operations/${gameId}`}>Пульт игры</Link>
        <Link className="builder-primary" href={`/games/${gameId}`}>Открыть анонс<ArrowRight aria-hidden="true" /></Link>
      </> : <>
        <button type="button" disabled={pending} className="builder-secondary" onClick={checkRoute}>Проверить</button>
        <button type="button" disabled={pending || !dirty} className="builder-secondary" onClick={() => change(false)}>Сохранить</button>
        <button type="button" disabled={pending} className="builder-primary" onClick={() => { if (checkRoute()) publication.current?.showModal(); }}>Опубликовать<ArrowRight aria-hidden="true" /></button>
      </>}
    </div>
    <dialog ref={publication} className="builder-dialog" aria-labelledby="publish-title">
      <form method="dialog">
        <h2 id="publish-title">Опубликовать игру?</h2>
        <p>Анонс появится в афише. Этот маршрут будет зафиксирован для игры.</p>
        <div className="builder-actions">
          <button className="builder-secondary" value="cancel">Отмена</button>
          <button className="builder-primary" value="publish" onClick={() => change(true)}>Опубликовать игру</button>
        </div>
      </form>
    </dialog>
  </>;
}
