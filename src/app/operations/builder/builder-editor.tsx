"use client";

import Link from "next/link";
import { SelectField } from "@/components/select-field";
import { WorkspaceLink } from "@/components/workspace-transition";
import Image from "next/image";
import { AlertTriangle, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, ChevronRight, Copy, Eye, File, GripVertical,
  LayoutGrid, MapPin, MoreHorizontal, Plus, Route, Trash2, UserRound } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { unstable_rethrow } from "next/navigation";
import { builderHasQuota, builderStatus, cleanBuilderCode, codeClasses, emptyBuilderPayload, generateBuilderCode, newBuilderStage, validateBuilder,
  type BuilderCity, type BuilderCode, type BuilderDraft, type BuilderIssue, type BuilderMediaAsset, type BuilderPayload, type BuilderStage } from "@/lib/game-builder";
import { checkBuilderDraft, publishBuilderDraft } from "./actions";
import { AnnouncementFields, BuilderFeedback, CodeChecklist, StageFields, type StageTab } from "./builder-fields";
import { GameCard } from "@/components/game-card";
import { GamePreparation } from "@/components/game-preparation";
import type { GameMediaSlot } from "@/lib/game-media";
import { DraftPreview } from "./draft-preview";
import { useBuilderSave } from "./use-builder-save";

type Panel = "announcement" | "route" | "stage" | "preview";
type Dialog = "template" | "issues" | "publication" | "remove";
const tabs: { value: StageTab; label: string }[] = [
  { value: "task", label: "Задание" }, { value: "point", label: "Точка и загадка" },
  { value: "codes", label: "Коды" }, { value: "hint", label: "Подсказка" },
];

function stageType(stage: BuilderStage) {
  return stage.riddle || stage.media?.riddle || stage.answers.length ? "Локация с загадкой" : "Короткая остановка";
}

function stageCount(count: number) {
  return `${count} ${count % 100 >= 11 && count % 100 <= 14 ? "этапов" :
    count % 10 === 1 ? "этап" : count % 10 >= 2 && count % 10 <= 4 ? "этапа" : "этапов"}`;
}

export function BuilderEditor({ scenario, city, player, playerName, canManageCities }: {
  scenario: BuilderDraft; city: BuilderCity; player: string; playerName: string; canManageCities: boolean;
}) {
  const initial = { ...emptyBuilderPayload, ...(scenario.payload ?? {}) };
  const [resolved, setResolved] = useState<Pick<BuilderDraft, "status" | "gameId" | "reviewNote">>();
  const gameId = resolved ? resolved.gameId : scenario.gameId;
  const [submitted, setSubmitted] = useState(false);
  const [panel, setPanel] = useState<Panel>(initial.stages.length ? "route" : "announcement");
  const [selected, setSelected] = useState(initial.stages[0]?.id);
  const [tab, setTab] = useState<StageTab>("task");
  const [stageMenu, setStageMenu] = useState(false);
  const [previewFrom, setPreviewFrom] = useState<Panel>("route");
  const [dragged, setDragged] = useState<string>();
  const [issues, setIssues] = useState<BuilderIssue[]>([]);
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [uploads, setUploads] = useState<string[]>([]);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [dialog, setDialog] = useState<Dialog>();
  const [checking, setChecking] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [manualSave, setManualSave] = useState(false);
  const modal = useRef<HTMLDialogElement>(null);
  const routeScroll = useRef(0);
  const openStatus = resolved?.status ?? scenario.status;
  const routeStatus = submitted && (openStatus === "draft" || openStatus === "changes_requested") ? "pending" : openStatus;
  const quotaBlocked = !scenario.quotaReserved && !builderHasQuota(city);
  const readOnly = !["draft", "changes_requested"].includes(routeStatus) || city.remaining === 0 && !scenario.quotaReserved;
  const draft = useBuilderSave(scenario, player, readOnly);
  const { payload, version, dirty, online: nowOnline } = draft;
  const stage = payload.stages.find(candidate => candidate.id === selected) ?? payload.stages[0];
  const stagePosition = stage ? payload.stages.indexOf(stage) : -1;
  const previewStage = stage;
  const previewKey = previewStage ? JSON.stringify(previewStage) : "empty";
  const title = payload.title.trim() || "Игра без названия";
  const count = stageCount(payload.stages.length);
  const problems = useMemo(() => validateBuilder(payload), [payload]);
  const stageIssues = new Set(problems.map(issue => issue.step));
  const busy = !draft.ready || resolving || checking || publishing;
  const { duplicates, used } = useMemo(() => {
    const duplicates = new Set<string>();
    const used = new Set<string>();
    for (const stage of payload.stages) {
      for (const code of stage.codes) {
        const clean = cleanBuilderCode(code.value);
        if (used.has(clean)) duplicates.add(clean);
        used.add(clean);
      }
    }
    return { duplicates, used };
  }, [payload.stages]);
  const stageUploadFailed = uploadErrors.some(key => (previewStage && key.startsWith(`${previewStage.id}/`)) ||
    (stagePosition === 0 && key === `${scenario.id}/intro`));
  const setUploadBusy = useCallback((key: string, active: boolean) => {
    setUploads(current => active ? [...new Set([...current, key])] : current.filter(value => value !== key));
  }, []);
  const setUploadError = useCallback((key: string, active: boolean) => {
    setUploadErrors(current => active ? [...new Set([...current, key])] : current.filter(value => value !== key));
  }, []);

  useEffect(() => {
    if ((!dirty || draft.localSaved) && !uploads.length && !uploadErrors.length) return;
    function beforeUnload(event: BeforeUnloadEvent) { event.preventDefault(); }
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty, draft.localSaved, uploads.length, uploadErrors.length]);

  useEffect(() => {
    if (dialog && modal.current && !modal.current.open) modal.current.showModal();
  }, [dialog]);

  useEffect(() => {
    function restoreScreen() {
      const state = window.history.state?.madzoneBuilder;
      if (state?.draft === scenario.id) {
        setPanel(state.panel);
        setSelected(state.selected);
        setTab(state.tab);
        setPreviewFrom(state.previewFrom);
      }
    }
    window.addEventListener("popstate", restoreScreen);
    return () => window.removeEventListener("popstate", restoreScreen);
  }, [scenario.id]);

  function update(patch: Partial<BuilderPayload>) {
    draft.edit(value => ({ ...value, ...patch }));
    setIssues([]);
  }

  function updateStage(id: string, patch: Partial<BuilderStage>) {
    draft.edit(value => ({ ...value, stages: value.stages.map(item => item.id === id ? { ...item, ...patch } : item) }));
    setIssues([]);
  }

  function changeMedia(id: string, slot: GameMediaSlot, asset?: BuilderMediaAsset) {
    draft.edit(value => ({ ...value, stages: value.stages.map(item => item.id === id
      ? { ...item, media: { ...item.media, [slot]: asset } } : item) }));
    setIssues([]);
  }

  function changeHintMedia(stageId: string, hintId: string, media?: BuilderMediaAsset) {
    draft.edit(value => ({ ...value, stages: value.stages.map(stage => stage.id === stageId
      ? { ...stage, hints: stage.hints?.map(hint => hint.id === hintId ? { ...hint, media } : hint) }
      : stage) }));
    setIssues([]);
  }

  function navigate(next: Panel, id = selected, section = tab, origin = previewFrom) {
    const desktop = matchMedia("(min-width: 900px)").matches;
    if (!desktop && panel === "route" && next !== "route") routeScroll.current = window.scrollY;
    const current = { draft: scenario.id, panel, selected, tab, previewFrom };
    window.history.replaceState({ madzoneBuilder: current }, "");
    const target = { draft: scenario.id, panel: next, selected: id, tab: section, previewFrom: origin };
    const method = next === panel ? "replaceState" : "pushState";
    window.history[method]({ madzoneBuilder: target }, "");
    setPanel(next);
    setSelected(id);
    setTab(section);
    setPreviewFrom(origin);
    setStageMenu(false);
    if (next !== panel) requestAnimationFrame(() => {
      window.scrollTo({ top: next === "route" && !desktop ? routeScroll.current : 0, behavior: "instant" });
      if (!desktop) {
        const target = next === "stage" ? "#builder-active-stage" : next === "preview" ? "#builder-preview-title"
          : next === "route" ? '.builder-stage-open[aria-current="step"], #stages' : ".builder-title h1";
        document.querySelector<HTMLElement>(target)?.focus({ preventScroll: true });
      }
    });
  }

  function openStage(id: string, section: StageTab = "task") {
    navigate("stage", id, section);
  }

  function newCodes(quantities: Partial<Record<BuilderCode["difficulty"], number>>) {
    const taken = new Set(used);
    return codeClasses.flatMap(difficulty => Array.from({ length: quantities[difficulty] ?? 0 }, () => {
      const value = generateBuilderCode(taken);
      taken.add(value);
      return { value, difficulty, isBonus: false, camouflaged: false };
    }));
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
    if (readOnly || busy) return;
    const stages = [...payload.stages];
    const current = stages.findIndex(value => value.id === id);
    const target = current + delta;
    if (current < 0 || target < 0 || target >= stages.length || target === current) return;
    const [item] = stages.splice(current, 1);
    stages.splice(target, 0, item);
    update({ stages });
    setAnnouncement(`Этап ${item.title || current + 1} перемещён на позицию ${target + 1}.`);
  }

  function duplicateStage() {
    if (!stage || readOnly || busy || payload.stages.length >= 99) return;
    const taken = new Set(used);
    const copy: BuilderStage = {
      ...stage, id: crypto.randomUUID(), title: `${(stage.title || "Этап").slice(0, 92)} · копия`,
      hints: stage.hints?.map(hint => ({ ...hint, id: hint.media ? hint.id : crypto.randomUUID() })),
      codes: stage.codes.map(code => {
        const value = generateBuilderCode(taken);
        taken.add(value);
        return { ...code, value };
      }),
    };
    const stages = [...payload.stages];
    stages.splice(stagePosition + 1, 0, copy);
    update({ stages });
    openStage(copy.id);
    setAnnouncement("Этап продублирован. Для копии выпущены новые коды.");
  }

  function removeStage() {
    if (!stage) return;
    const stages = payload.stages.filter(value => value.id !== stage.id);
    setUploadErrors(current => current.filter(key => !key.startsWith(`${stage.id}/`)));
    update({ stages });
    modal.current?.close();
    navigate("route", stages[Math.min(stagePosition, stages.length - 1)]?.id);
  }

  function focusIssue(issue: BuilderIssue) {
    modal.current?.close();
    if (issue.step) {
      const section = ["stage-codes", "stage-completion"].includes(issue.field) ? "codes" : issue.field === "stage-hint" ? "hint"
        : ["stage-point", "stage-answer", "stage-solution"].includes(issue.field) ? "point" : "task";
      openStage(issue.step, section);
    } else navigate(issue.field === "stages" ? "route" : "announcement");
    requestAnimationFrame(() => {
      const target = document.getElementById(issue.step ? `${issue.step}-${issue.field}` : issue.field);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "nearest", behavior: "instant" });
    });
  }

  async function checkRoute(publish: boolean) {
    setError("");
    setIssues(problems);
    if (problems.length) { setDialog("issues"); return; }
    if (uploads.length || uploadErrors.length) {
      setError("Заверши загрузку вложений или убери неудавшиеся файлы перед проверкой.");
      return;
    }
    setChecking(true);
    try {
      const currentVersion = await draft.flush();
      if (currentVersion === null) {
        setError("Сначала дождись сохранения маршрута на сервере.");
        return;
      }
      const result = await checkBuilderDraft(scenario.id, currentVersion);
      if (result.error !== undefined) {
        if (result.field) {
          setIssues([{ field: result.field, message: result.error, step: result.position ? payload.stages[result.position - 1]?.id : undefined }]);
          setDialog("issues");
          return;
        }
        if (result.conflict) draft.markConflict();
        setError(result.error);
        return;
      }
      if (publish) setDialog("publication");
      else setAnnouncement("Маршрут прошёл проверку");
    } catch (reason) {
      unstable_rethrow(reason);
      setError("Не удалось проверить маршрут. Проверь связь и повтори.");
    } finally { setChecking(false); }
  }

  async function change(publish: boolean, afterSave?: Panel) {
    setError("");
    setAnnouncement("");
    if (afterSave) navigate(afterSave);
    if (publish) setPublishing(true);
    else setManualSave(true);
    try {
      const currentVersion = await draft.flush();
      if (currentVersion === null) {
        if (publish) setError("Сначала дождись сохранения маршрута на сервере.");
        return;
      }
      if (publish) {
        const result = await publishBuilderDraft(scenario.id, currentVersion);
        if (result.error !== undefined) {
          setError(result.error);
          if (result.conflict) draft.markConflict();
          return;
        }
        setSubmitted(true);
        setAnnouncement("Маршрут отправлен на согласование.");
      }
    } catch (reason) {
      unstable_rethrow(reason);
      setError("Не удалось отправить маршрут. Проверь связь и повтори.");
    } finally {
      setPublishing(false);
      setManualSave(false);
      if (publish) modal.current?.close();
    }
  }

  async function resolveVersion(keepLocal: boolean) {
    if (!window.confirm(keepLocal ? "Замени последнюю серверную версию своими правками?"
      : "Открыть версию с сервера и сбросить правки в этой вкладке?")) return;
    setResolving(true);
    setError("");
    const result = await draft.loadServer(keepLocal);
    setResolving(false);
    if (result) setResolved(result);
    else setError("Не удалось получить версию с сервера. Правки остались в редакторе.");
  }

  function downloadRecovery(data: BuilderPayload) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `madzone-${scenario.id.slice(0, 8)}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const handleLeave = () => ((!dirty || draft.localSaved) && !uploads.length && !uploadErrors.length) ||
    window.confirm("В редакторе остались правки или вложения без копии. Выйти?");
  const pageTitle = panel === "stage" ? "Маршрут" : panel === "preview" ? "Предпросмотр" : "Конструктор";
  const date = payload.startsAt ? new Date(payload.startsAt + ":00Z") : undefined;
  const displayDate = date && !Number.isNaN(date.valueOf())
    ? new Intl.DateTimeFormat("ru", { day: "numeric", month: "short", timeZone: "UTC" }).format(date) : undefined;
  const keepMessage = draft.localSaved ? "Правки сохранены на устройстве" : "Правки в этой вкладке";
  const saveMessages = {
    saved: "Сохранено", waiting: "Сохраняем…", saving: "Сохраняем…", retry: `${keepMessage} · повторяем`,
    conflict: "Изменилась версия на сервере", locked: "Маршрут закрыт для правок", sign_in: "Сессия истекла",
    forbidden: "Доступ к черновику закрыт", invalid: "Правки не приняты сервером", invalid_media: "Проверь вложения этапов",
  };
  const status = readOnly ? builderStatus[routeStatus] : publishing ? "Отправляем…" : checking ? "Проверяем…"
    : uploads.length ? "Загрузка вложения…" : uploadErrors.length ? "Есть ошибка загрузки"
      : !nowOnline ? dirty ? `Нет связи · ${keepMessage.toLowerCase()}` : "Нет связи"
        : saveMessages[draft.status];
  const canSend = nowOnline && !["conflict", "locked", "forbidden", "sign_in", "invalid", "invalid_media"].includes(draft.status);
  const canResolve = draft.status === "conflict" || draft.status === "locked";
  const reviewNote = resolved ? resolved.reviewNote : scenario.reviewNote;
  const openPreview = () => navigate("preview", previewStage?.id, tab, panel);
  const closePreview = () => navigate(previewFrom);
  const guard = (event: { preventDefault(): void }) => { if (!handleLeave()) event.preventDefault(); };

  return <main className="builder builder-app" id="main" data-panel={panel}>
    <nav className="builder-rail" aria-label="Игры организатора">
      <Link href="/operations/builder" className="builder-brand" aria-label="MADZONE · Конструктор" onNavigate={guard}>
        <Image src="/brand/monogram.webp" alt="" width={40} height={30} />
      </Link>
      <Link href="/operations/builder" aria-current="true" onNavigate={guard}><LayoutGrid />Игры</Link>
      <WorkspaceLink href="/operations" onNavigate={guard}><Route />Диспетчерская</WorkspaceLink>
      {canManageCities && <WorkspaceLink href="/operations/admin" onNavigate={guard}><MapPin />Города</WorkspaceLink>}
      <WorkspaceLink href="/account" onNavigate={guard}><UserRound />Профиль</WorkspaceLink>
    </nav>

    <header className="builder-top">
      <div className="builder-breadcrumb"><span>MADZONE</span><span aria-hidden="true">/</span>
        <Link href="/operations/builder" onNavigate={guard}>Конструктор</Link><span aria-hidden="true">/</span><span>{title}</span>
      </div>
      <WorkspaceLink className="builder-avatar" href="/account" aria-label={`Профиль · ${playerName}`} onNavigate={guard}>
        {playerName.split(/[\s_-]+/).slice(0, 2).map(part => part.charAt(0).toUpperCase()).join("")}
      </WorkspaceLink>
      <div className="builder-mobile-top">
        {panel === "stage" || panel === "preview"
          ? <button className="builder-icon" type="button" aria-label={panel === "stage" ? "К этапам" : "К редактору"}
              onClick={() => panel === "stage" ? navigate("route") : closePreview()}><ArrowLeft /></button>
          : <Link className="builder-icon" href="/operations/builder" aria-label="К играм организатора" onNavigate={guard}><ArrowLeft /></Link>}
        <span><strong id="builder-preview-title" tabIndex={-1}>{pageTitle}</strong>
          <small>{panel === "stage" || panel === "preview" ? title : "Игры организатора"}</small></span>
      </div>
    </header>

    <div className="builder-heading">
      <header className="builder-title">
        <div><h1 tabIndex={-1}>{title}</h1><p className="builder-muted">{city.name} · <span className="builder-desktop-count">{count}</span>
          <span className="builder-mobile-state">{builderStatus[routeStatus]}</span></p></div>
        <span className="builder-state" data-published={routeStatus === "published"}>{builderStatus[routeStatus]}</span>
        {(routeStatus === "changes_requested" || routeStatus === "rejected") && reviewNote && <p className="builder-muted">{reviewNote}</p>}
      </header>
      <nav className="builder-tabs" aria-label="Разделы черновика">
        <button type="button" aria-pressed={panel === "announcement"} onClick={() => navigate("announcement")}>Анонс</button>
        <button type="button" aria-pressed={panel === "route" || panel === "stage"} onClick={() => navigate("route")}>Маршрут · {payload.stages.length}</button>
        <button type="button" aria-pressed={panel === "preview"} onClick={openPreview}>
          <span className="builder-desktop-count">Предпросмотр</span><span className="builder-mobile-state">Прогон</span>
        </button>
      </nav>
    </div>

    {quotaBlocked && ["draft", "changes_requested"].includes(routeStatus) &&
      <p className="builder-feedback" role="status">Свободных допусков нет. Маршрут можно открыть, а отправить после обновления лимита.</p>}
    {(error || draft.recovery || canResolve || dirty && !canSend && nowOnline || dirty && !draft.localSaved) && <div className="builder-notices">
      {error && <BuilderFeedback>{error}</BuilderFeedback>}
      {dirty && !draft.localSaved && <BuilderFeedback>Браузер не сохранил локальную копию. Сохрани файл перед выходом.</BuilderFeedback>}
      {dirty && (canResolve || !canSend && nowOnline || !draft.localSaved) && <div className="builder-recovery">
        <p>{saveMessages[draft.status]}</p>
        {canResolve && <button className="builder-secondary" type="button" disabled={busy || !nowOnline}
          onClick={() => void resolveVersion(false)}>Открыть версию с сервера</button>}
        {draft.status === "conflict" && <button className="builder-text" type="button" disabled={busy || !nowOnline}
          onClick={() => void resolveVersion(true)}>Заменить своими правками</button>}
        <button className="builder-text" type="button" onClick={() => downloadRecovery(payload)}>Скачать мои правки</button>
      </div>}
      {draft.recovery && <div className="builder-recovery">
        <p>На этом устройстве есть локальные правки.</p>
        <button type="button" className="builder-secondary" disabled={dirty || busy}
          onClick={() => { if (draft.recovery) draft.restore(draft.recovery); }}>Открыть локальные правки</button>
        <button type="button" className="builder-text"
          onClick={() => { if (draft.recovery) downloadRecovery(draft.recovery.data.payload); }}>Скачать копию</button>
      </div>}
    </div>}

    <div className="builder-workspace" data-panel={panel}>
      <aside className="builder-sidebar" aria-labelledby="builder-stage-list">
        <div className="builder-section-row"><h2 id="builder-stage-list"><span className="builder-desktop-count">Маршрут</span>
          <span className="builder-mobile-state">Этапы</span></h2><span className="builder-muted">{count}</span></div>
        <ol className="builder-stage-list" id="stages" tabIndex={-1}>
          {payload.stages.map((value, index) => {
            const invalid = stageIssues.has(value.id) || uploadErrors.some(key => key.startsWith(`${value.id}/`));
            return <li key={value.id} data-selected={previewStage?.id === value.id}
              draggable={!readOnly && !busy} onDragStart={event => {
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
              <button type="button" className="builder-stage-open" onClick={() => openStage(value.id, value.id === selected ? tab : "task")}
                aria-current={previewStage?.id === value.id ? "step" : undefined}>
                {!readOnly && <GripVertical className="builder-grip" aria-hidden="true" />}
                <span className="builder-order">{String(index + 1).padStart(2, "0")}</span>
                <span className="builder-stage-name"><strong>{value.title || "Без названия"}</strong><small>{stageType(value)}</small></span>
                {invalid ? <AlertTriangle className="builder-stage-warning" size={15} aria-label="Есть замечания" />
                  : <><Check className="builder-desktop-count" size={15} aria-label="Готов" />
                    <ChevronRight className="builder-mobile-state" size={15} aria-hidden="true" /></>}
              </button>
            </li>;
          })}
        </ol>
        {!payload.stages.length && <p className="builder-muted builder-empty">В маршруте пока нет этапов.</p>}
        {!readOnly && <button className="builder-secondary builder-add-button" type="button"
          disabled={busy || payload.stages.length >= 99} onClick={() => setDialog("template")}><Plus />Добавить этап</button>}
        {payload.stages.some(stage => stage.codes.length > 0) && <CodeChecklist stages={payload.stages} id={scenario.id} label="Скачать коды маршрута" />}
        <div className="builder-mobile-route-status">
          <div className="builder-dock-status" role="status" data-state={!nowOnline || dirty || uploadErrors.length ? "waiting" : "saved"}>
            <span>{status}</span>{announcement && <small>{announcement}</small>}
          </div>
          {!readOnly && dirty && canSend && <button className="builder-text" type="button" disabled={busy || manualSave}
            onClick={() => void change(false)}>Сохранить</button>}
        </div>
        {!readOnly && <p className="builder-muted builder-route-help"><span className="builder-desktop-count">Перетащи этапы, чтобы изменить порядок.</span>
          <span className="builder-mobile-state">Открой этап, чтобы изменить задание, точку, коды и подсказку.</span></p>}
      </aside>

      <div className="builder-content builder-announcement-content" hidden={panel !== "announcement"}>
        <fieldset className="builder-fields-box" disabled={readOnly || busy}>
          <AnnouncementFields payload={payload} update={update} city={city.name} timeZone={city.timeZone}
            draft={scenario.id} readOnly={readOnly} setUploadBusy={setUploadBusy} setUploadError={setUploadError} />
        </fieldset>
      </div>
      <aside className="builder-announcement-preview" hidden={panel !== "announcement"}>
        <h2 className="builder-eyebrow">Предпросмотр анонса</h2>
        <GameCard title={title} image="/images/announcement-night.webp" date={displayDate} location={city.name}
          time={payload.startsAt.split("T")[1]} summary={payload.summary.trim()} action="Подать заявку" />
        <GamePreparation territory={payload.territory} equipment={payload.equipment} />
      </aside>

      <div className="builder-content builder-stage-content">
        {previewStage ? <>
          <div className="builder-stage-heading">
            <p className="builder-eyebrow">Этап {String(payload.stages.indexOf(previewStage) + 1).padStart(2, "0")}
              <span className="builder-mobile-state"> / {String(payload.stages.length).padStart(2, "0")}</span></p>
            <h2 id="builder-active-stage" tabIndex={-1}>{previewStage.title || "Этап без названия"}</h2>
            <p className="builder-muted builder-mobile-state">{stageType(previewStage)}</p>
            <button type="button" className="builder-text builder-stage-preview" onClick={openPreview}><Eye size={16} />Предпросмотр</button>
            {!readOnly && <div className="builder-stage-menu">
              <button type="button" className="builder-icon" aria-label="Действия с этапом" aria-expanded={stageMenu}
                onClick={() => setStageMenu(!stageMenu)}><MoreHorizontal /></button>
              {stageMenu && <div className="builder-popover">
                <button type="button" className="builder-text"
                  disabled={busy || payload.stages.length >= 99 || Boolean(stage && uploads.some(key => key.startsWith(`${stage.id}/`)))}
                  onClick={duplicateStage}><Copy size={16} aria-hidden="true" />Дублировать этап</button>
                <button type="button" className="builder-text" disabled={busy || stagePosition <= 0}
                  onClick={() => { if (stage) moveStage(stage.id, -1); setStageMenu(false); }}><ArrowUp size={16} />Поднять этап</button>
                <button type="button" className="builder-text" disabled={busy || stagePosition < 0 || stagePosition === payload.stages.length - 1}
                  onClick={() => { if (stage) moveStage(stage.id, 1); setStageMenu(false); }}><ArrowDown size={16} />Опустить этап</button>
              <button type="button" className="builder-text builder-code-error"
                disabled={busy || !stage || uploads.some(key => key.startsWith(`${stage.id}/`))}
                  onClick={() => { setStageMenu(false); setDialog("remove"); }}><Trash2 size={16} />Удалить этап</button>
              </div>}
            </div>}
          </div>
          <nav className="builder-tabs builder-stage-tabs" aria-label="Разделы этапа">
            {tabs.map(({ value, label }) => <button key={value} type="button" aria-pressed={tab === value}
              onClick={() => navigate(panel, previewStage.id, value)}>{label}</button>)}
          </nav>
          {payload.stages.filter(value => value.id === previewStage.id ||
            [...uploads, ...uploadErrors].some(key => key.startsWith(`${value.id}/`))).map(value => (
            <fieldset key={value.id} className="builder-fields-box" hidden={value.id !== previewStage.id} disabled={readOnly || busy}>
              <StageFields stage={value} tab={tab} update={patch => updateStage(value.id, patch)} generate={newCodes}
                draft={scenario.id} readOnly={readOnly} changeMedia={(slot, asset) => changeMedia(value.id, slot, asset)}
                changeHintMedia={(id, asset) => changeHintMedia(value.id, id, asset)}
                setUploadBusy={setUploadBusy} setUploadError={setUploadError} duplicates={duplicates} />
            </fieldset>
          ))}
        </> : <p className="builder-muted">Добавь этап, чтобы начать собирать маршрут.</p>}
      </div>

      <aside className="builder-preview">
        <div className="builder-section-row builder-preview-title">
          <h2>Предпросмотр</h2>
          {panel !== "preview" && previewStage && <button className="builder-icon" type="button" onClick={openPreview}
            aria-label="Открыть тестовый прогон"><Eye /></button>}
        </div>
        <p className="builder-eyebrow">{panel === "preview" ? "Тестовый режим" : "Адаптивный вид игрока"}</p>
        {panel === "preview" && payload.stages.length > 1 && <SelectField className="builder-field builder-preview-select"
          label="Этап" value={previewStage?.id ?? ""} onValueChange={value => navigate("preview", value)}
          options={payload.stages.map((stage, index) => ({ value: stage.id, label: `${index + 1}. ${stage.title || "Без названия"}` }))} />}
        {stageUploadFailed ? <p className="builder-warning"><AlertTriangle size={18} />Вложение ещё не загружено. Повтори загрузку в редакторе.</p>
          : <DraftPreview key={previewKey} draft={scenario.id} stage={previewStage} duration={Math.max(0, payload.durationMinutes * 60)}
              intro={payload.intro} introMedia={payload.introMedia}
              position={previewStage ? payload.stages.indexOf(previewStage) + 1 : 0} total={payload.stages.length} />}
        <p className="builder-muted">Тестовый прогон не влияет на игру и статистику.</p>
      </aside>
    </div>

    <div className="builder-dock">
      <div className="builder-dock-status" role="status" data-state={!nowOnline || dirty || uploadErrors.length ? "waiting" : "saved"}>
        <span>{status}</span>{announcement && announcement !== status && <small>{announcement}</small>}
      </div>
      <div className="builder-dock-actions">
        {panel === "preview" ? <button className="builder-secondary" type="button" onClick={closePreview}><ArrowLeft />К редактору</button>
          : readOnly && gameId ? <>
            <WorkspaceLink className="builder-secondary" href={`/operations/${gameId}`} onNavigate={guard}>Пульт игры</WorkspaceLink>
            <Link className="builder-primary" href={`/games/${gameId}`}>Открыть анонс<ArrowRight /></Link>
          </> : readOnly ? <button className="builder-secondary" type="button" onClick={openPreview}><Eye />Предпросмотр</button> : <>
            {panel !== "announcement" && <button type="button" disabled={busy || !canSend} className="builder-secondary builder-check-route"
              onClick={() => void checkRoute(false)}><Check />Проверить</button>}
            <button type="button" disabled={busy || manualSave || !dirty || !canSend} className="builder-secondary builder-save-draft"
              onClick={() => void change(false)}>Сохранить</button>
            {panel === "stage" && <button type="button" disabled={busy} className="builder-primary builder-save-stage"
              onClick={() => void change(false, "route")}><Check />Готово</button>}
            {panel === "announcement"
              ? <button type="button" className="builder-primary" onClick={() => navigate("route")}><ArrowRight />К маршруту</button>
              : <button type="button" disabled={busy || !canSend || quotaBlocked || Boolean(uploads.length || uploadErrors.length)} className="builder-primary builder-publish"
                  onClick={() => void checkRoute(true)}><ArrowRight />На согласование</button>}
          </>}
      </div>
    </div>

    <dialog ref={modal} className="builder-dialog" aria-labelledby="builder-dialog-title" onClose={() => setDialog(undefined)}
      data-confirmation={dialog === "publication" || dialog === "remove" || undefined}
      onCancel={event => { if (publishing) event.preventDefault(); }}>
      {dialog === "template" && <>
        <h2 id="builder-dialog-title">Новый этап</h2>
        <p>Выбери тип. Настройки можно изменить позже.</p>
        <div className="builder-dialog-list">
          <button type="button" onClick={() => { modal.current?.close(); addStage(false); }}>
            <MapPin /><span><strong>Короткая остановка</strong><small>Точка сразу открыта, поиск кодов</small></span><ChevronRight />
          </button>
          <button type="button" onClick={() => { modal.current?.close(); addStage(true); }}>
            <Route /><span><strong>Локация с загадкой</strong><small>Сначала ответ, затем точка и коды</small></span><ChevronRight />
          </button>
        </div>
        <button type="button" className="builder-secondary builder-dialog-wide" onClick={() => modal.current?.close()}>Отмена</button>
      </>}
      {dialog === "issues" && <>
        <h2 id="builder-dialog-title">Нужно исправить {issues.length} {issues.length % 100 >= 11 && issues.length % 100 <= 14 ? "пунктов" :
          issues.length % 10 === 1 ? "пункт" : issues.length % 10 >= 2 && issues.length % 10 <= 4 ? "пункта" : "пунктов"}</h2>
        <p>Маршрут пока не готов к публикации.</p>
        <div className="builder-dialog-list">
          {issues.map((issue, index) => {
            const order = issue.step ? payload.stages.findIndex(value => value.id === issue.step) : -1;
            return <button key={index} type="button" onClick={() => focusIssue(issue)}>
              <AlertTriangle /><span><strong>{order >= 0 ? `Этап ${String(order + 1).padStart(2, "0")} · ${payload.stages[order].title || "Без названия"}`
                : issue.field === "stages" ? "Маршрут" : "Анонс"}</strong><small>{issue.message.replace(/^Этап \d+\. /, "")}</small></span><ChevronRight />
            </button>;
          })}
        </div>
        <button type="button" className="builder-secondary builder-dialog-wide" onClick={() => modal.current?.close()}>Вернуться к маршруту</button>
      </>}
      {dialog === "publication" && <>
        <h2 id="builder-dialog-title">Отправить маршрут на согласование?</h2>
        <p>{title} · {city.name}</p>
        <div className="builder-dialog-list builder-publish-list">
          <div><Check /><span><strong>{count}</strong><small>Маршрут прошёл серверную проверку</small></span><span className="builder-success">Готово</span></div>
          <div><File /><span><strong>Версия {version}</strong><small>Командование увидит текущий маршрут</small></span></div>
        </div>
        <p className="builder-warning"><AlertTriangle size={18} />Регистрация откроется после одобрения.</p>
        <div className="builder-dialog-actions">
          <button type="button" className="builder-secondary" disabled={publishing} onClick={() => modal.current?.close()}>Отмена</button>
          <button type="button" className="builder-primary" disabled={publishing} onClick={() => change(true)}><ArrowRight />
            {publishing ? "Отправляем…" : "Отправить на согласование"}</button>
        </div>
      </>}
      {dialog === "remove" && <>
        <h2 id="builder-dialog-title">Удалить этап?</h2>
        <p>{stage?.title || "Этап без названия"} исчезнет из черновика.</p>
        <div className="builder-dialog-actions">
          <button type="button" className="builder-secondary" onClick={() => modal.current?.close()}>Отмена</button>
          <button type="button" className="builder-danger" onClick={removeStage}><Trash2 />Удалить этап</button>
        </div>
      </>}
    </dialog>
  </main>;
}
