"use client";

import { GameCard } from "@/components/game-card";
import { gameCover } from "@/lib/game-covers";
import dynamic from "next/dynamic";
import Link from "next/link";
import { WorkspaceLink } from "@/components/workspace-transition";
import Image from "next/image";
import { AlertTriangle, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, ChevronRight, Copy, Eye, File, GripVertical,
  LayoutGrid, Workflow, MapPin, MoreHorizontal, Pause, Play, Plus, Route, Trash2, UserRound } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { unstable_rethrow } from "next/navigation";
import { appendLocation, builderHasQuota, builderStatus, cleanBuilderCode, clockGateLabels, emptyBuilderPayload, gameKindLabels, gameFormatLabels, generateBuilderCode, newBuilderStage, setShumSignal, validateBuilder,
  type BuilderCity, type BuilderDraft, type BuilderIssue, type BuilderMediaAsset, type BuilderPayload, type BuilderStage, type ClockGate } from "@/lib/game-builder";
import { codePlanSummary, fillCodePlan } from "@/lib/builder-code-plan";
import { channelScript } from "@/lib/second-channel";
import { reservedStoryCodes, storyCatalog } from "@/lib/story-builder";
import { StoryEditor, StoryIndex } from "./story-editor";
import { checkSavedRoute, sendCheckedRoute } from "./builder-review";
import { AnnouncementFields, BuilderFeedback, StageFields } from "./builder-fields";
import { BuilderCodeSheet } from "./builder-code-sheet";
import { BuilderAtlas } from "./builder-atlas";
import { announcementSteps, FlowHeading, FlowPrompt, FlowSteps, stageSteps, type AnnouncementStep, type StageTab } from "./builder-flow";
import { GamePreparation } from "@/components/game-preparation";
import { useDialogMotion } from "@/components/use-dialog-motion";
import type { GameMediaSlot } from "@/lib/game-media";
import { DraftRun } from "./draft-preview";
import { useBuilderSave } from "./use-builder-save";

const RouteMap = dynamic(() => import("./route-map"), { loading: () => <p role="status" className="builder-muted builder-map-loading">Открываем карту…</p> });

type Panel = "map" | "announcement" | "route" | "stage" | "preview";
type Dialog = "template" | "issues" | "publication" | "remove" | "codes" | "reconcile";
const scheduleFields = ["startsAt", "registrationClosesAt", "meetingPoint", "durationMinutes"];
const mobileBuilder = "(max-width: 899px)";

function builderScroller(body: HTMLElement | null) {
  return body && matchMedia(mobileBuilder).matches ? body : window;
}

function focusBuilderScreen(scroll: HTMLElement | Window, heading: string, top: number, field?: string) {
  function visible(id: string) {
    return [...document.querySelectorAll<HTMLElement>(`#${CSS.escape(id)}`)]
      .find(element => element.getClientRects().length > 0);
  }
  const control = field && visible(field);
  if (control) {
    const story = control.closest<HTMLDetailsElement>("details[data-story]");
    if (story) story.open = true;
    control.focus({ preventScroll: true });
    control.scrollIntoView({ block: "nearest", behavior: "instant" });
    return;
  }
  scroll.scrollTo({ top, behavior: "instant" });
  visible(heading)?.focus({ preventScroll: true });
}

function stageType(stage: BuilderStage) {
  if (stage.clockGate) return clockGateLabels[stage.clockGate];
  return stage.riddle || stage.media?.riddle || stage.answers.length ? "Локация с загадкой" : "Короткая остановка";
}

function stageCount(count: number) {
  return `${count} ${count % 100 >= 11 && count % 100 <= 14 ? "этапов" :
    count % 10 === 1 ? "этап" : count % 10 >= 2 && count % 10 <= 4 ? "этапа" : "этапов"}`;
}

export function BuilderEditor({ scenario, city, player, playerName, canManageCities, festive, reviewPath }: {
  scenario: BuilderDraft; city: BuilderCity; player: string; playerName: string; canManageCities: boolean; festive: boolean;
  reviewPath?: string;
}) {
  const initial = { ...emptyBuilderPayload, ...(scenario.payload ?? {}) };
  const [resolved, setResolved] = useState<Pick<BuilderDraft, "status" | "gameId" | "reviewNote">>();
  const gameId = resolved ? resolved.gameId : scenario.gameId;
  const [submitted, setSubmitted] = useState(false);
  const [panel, setPanel] = useState<Panel>(initial.stages.length ? "route" : "announcement");
  const [fromMap, setFromMap] = useState(false);
  const [mapView, setMapView] = useState({ zoom: 100, expanded: "", routeOnly: false });
  const [selected, setSelected] = useState(initial.stages[0]?.id);
  const [tab, setTab] = useState<StageTab>("task");
  const [announcementStep, setAnnouncementStep] = useState<AnnouncementStep>("details");
  const [stageMenu, setStageMenu] = useState(false);
  const [previewFrom, setPreviewFrom] = useState<Panel>("route");
  const [dragged, setDragged] = useState<string>();
  const [dropTarget, setDropTarget] = useState<string>();
  const [issues, setIssues] = useState<BuilderIssue[]>([]);
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [uploads, setUploads] = useState<string[]>([]);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [dialog, setDialog] = useState<Dialog>();
  const [codeScope, setCodeScope] = useState<string>();
  const [reconcileScope, setReconcileScope] = useState<string>();
  const [checking, setChecking] = useState(false);
  const [checkedVersion, setCheckedVersion] = useState<number>();
  const [publishing, setPublishing] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [manualSave, setManualSave] = useState(false);
  const modal = useRef<HTMLDialogElement>(null);
  const addStageTrigger = useRef<HTMLButtonElement>(null);
  const shell = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const routeScroll = useRef(0);
  const screenFocus = useRef<{ heading: string; top: number; field?: string }>(null);
  const openStatus = resolved?.status ?? scenario.status;
  const routeStatus = submitted && (openStatus === "draft" || openStatus === "changes_requested") ? "pending" : openStatus;
  const quotaBlocked = !scenario.quotaReserved && !builderHasQuota(city);
  const readOnly = !["draft", "changes_requested"].includes(routeStatus) || city.remaining === 0 && !scenario.quotaReserved;
  const draft = useBuilderSave(scenario, player, readOnly);
  const { payload, dirty, online: nowOnline } = draft;
  const stage = payload.stages.find(candidate => candidate.id === selected) ?? payload.stages[0];
  const stagePosition = stage ? payload.stages.indexOf(stage) : -1;
  const previewStage = stage;
  const announcementIndex = announcementSteps.findIndex(step => step.value === announcementStep);
  const currentAnnouncement = announcementSteps[announcementIndex];
  const stageStepIndex = stageSteps.findIndex(step => step.value === tab);
  const currentStageStep = stageSteps[stageStepIndex];
  const title = payload.title.trim() || "Игра без названия";
  const kindLabel = gameKindLabels[payload.gameKind ?? "main"];
  const signalStage = payload.stages.findIndex(item => item.codes.some(code => code.isShumSignal));
  const isPrequel = payload.gameKind === "prequel";
  const linkOptions = isPrequel ? scenario.mainGames : scenario.prequelGames;
  const selectedLink = linkOptions?.find(game => game.id === (isPrequel ? payload.mainGameId : payload.prequelId));
  const linkedGames = scenario.publishedLinks ?? (selectedLink ? [selectedLink] : []);
  const mainGame = isPrequel ? linkedGames[0] : undefined;
  const count = stageCount(payload.stages.length);
  const codePlans = useMemo(() => payload.stages.map(stage => ({ stage, ...codePlanSummary(stage, readOnly) })), [payload.stages, readOnly]);
  const routeMissing = codePlans.reduce((total, plan) => total + plan.missing, 0);
  const routeHasSurplus = codePlans.some(plan => plan.remove.length);
  const codeRemovals = dialog === "reconcile" ? codePlans.filter(plan => plan.remove.length &&
    (!reconcileScope || plan.stage.id === reconcileScope)) : [];
  const problems = useMemo(() => validateBuilder(payload), [payload]);
  const catalog = useMemo(() => storyCatalog(payload.stages), [payload.stages]);
  const visibleIssues = issues.length ? issues : problems;
  const stageIssues = new Set(problems.map(issue => issue.step));
  const busy = !draft.ready || resolving || checking || publishing;
  const { duplicates, used } = useMemo(() => {
    const duplicates = new Set<string>();
    const used = new Set(reservedStoryCodes(payload.stages));
    for (const stage of payload.stages) {
      for (const code of stage.codes) {
        const clean = cleanBuilderCode(code.value);
        if (used.has(clean)) duplicates.add(clean);
        used.add(clean);
      }
    }
    return { duplicates, used };
  }, [payload.stages]);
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

  useDialogMotion(modal);

  useEffect(() => {
    if (dialog && modal.current && !modal.current.open) modal.current.showModal();
  }, [dialog]);

  useEffect(() => {
    function restoreScreen() {
      const state = window.history.state?.madzoneBuilder;
      if (state?.draft === scenario.id) {
        setPanel(state.panel);
        setFromMap(!!state.fromMap);
        setSelected(state.selected);
        setTab(state.tab);
        setAnnouncementStep(state.announcementStep ?? "details");
        setPreviewFrom(state.previewFrom);
      }
    }
    const restored = requestAnimationFrame(restoreScreen);
    window.addEventListener("popstate", restoreScreen);
    return () => {
      cancelAnimationFrame(restored);
      window.removeEventListener("popstate", restoreScreen);
    };
  }, [scenario.id]);

  useEffect(() => {
    const element = shell.current;
    const visibleArea = window.visualViewport;
    if (!element || !visibleArea) return;
    const workspace: HTMLElement = element;
    const viewport: VisualViewport = visibleArea;
    const mobile = matchMedia(mobileBuilder);
    let frame = 0;
    function syncKeyboard() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const active = document.activeElement;
        const editing = active instanceof HTMLElement && workspace.contains(active) && !active.closest("dialog") &&
          active.matches('textarea:not([readonly]), input:not([readonly],[type="checkbox"],[type="radio"],[type="file"]), [contenteditable="true"]');
        // Browser chrome also changes the visual viewport. Only a keyboard-sized resize of an editable view changes the shell.
        const keyboard = mobile.matches && editing && Math.abs(viewport.scale - 1) < .02 &&
          document.documentElement.clientHeight - viewport.height > 115;
        if (keyboard) workspace.style.setProperty("--builder-keyboard-height", `${Math.floor(viewport.height)}px`);
        else workspace.style.removeProperty("--builder-keyboard-height");
      });
    }
    viewport.addEventListener("resize", syncKeyboard);
    mobile.addEventListener("change", syncKeyboard);
    workspace.addEventListener("focusin", syncKeyboard);
    workspace.addEventListener("focusout", syncKeyboard);
    syncKeyboard();
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", syncKeyboard);
      mobile.removeEventListener("change", syncKeyboard);
      workspace.removeEventListener("focusin", syncKeyboard);
      workspace.removeEventListener("focusout", syncKeyboard);
      workspace.style.removeProperty("--builder-keyboard-height");
    };
  }, []);

  useLayoutEffect(() => {
    const target = screenFocus.current;
    if (!target) return;
    screenFocus.current = null;
    focusBuilderScreen(builderScroller(body.current), target.heading, target.top, target.field);
  }, [panel, selected, tab, announcementStep]);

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

  function changeChannelMedia(stageId: string, roleId: string, media?: BuilderMediaAsset) {
    draft.edit(value => ({ ...value, stages: value.stages.map(stage => {
      if (stage.id !== stageId || !stage.channel) return stage;
      const channel = channelScript(stage.channel);
      return { ...stage, channel: { ...channel, roles: channel.roles.map((role, index) =>
        (role.id ?? String(index + 1)) === roleId ? { ...role, id: roleId, media } : role) } };
    }) }));
    setIssues([]);
  }

  function changeStoryMedia(stageId: string, id: string, media?: BuilderMediaAsset) {
    draft.edit(value => ({ ...value, stages: value.stages.map(stage => stage.id === stageId
      ? { ...stage, story: stage.story?.map(item => item.id === id ? { ...item, media } : item) }
      : stage) }));
    setIssues([]);
  }

  function changeHintMedia(stageId: string, hintId: string, media?: BuilderMediaAsset) {
    draft.edit(value => ({ ...value, stages: value.stages.map(stage => stage.id === stageId
      ? { ...stage, hints: stage.hints?.map(hint => hint.id === hintId ? { ...hint, media } : hint) }
      : stage) }));
    setIssues([]);
  }

  function navigate(next: Panel, id = selected, section = tab, origin = previewFrom, nextAnnouncement = announcementStep, field?: string) {
    if (panel === "route" && next !== "route") {
      const scroller = builderScroller(body.current);
      routeScroll.current = scroller instanceof HTMLElement ? scroller.scrollTop : scroller.scrollY;
    }
    const current = { draft: scenario.id, fromMap, panel, selected, tab, previewFrom, announcementStep };
    window.history.replaceState({ madzoneBuilder: current }, "");
    const viaMap = next === "map" || (next !== "route" && next !== "announcement" && fromMap);
    setFromMap(viaMap);
    const target = { draft: scenario.id, fromMap: viaMap, panel: next, selected: id, tab: section, previewFrom: origin, announcementStep: nextAnnouncement };
    const changed = next !== panel || id !== selected || section !== tab || nextAnnouncement !== announcementStep;
    const method = changed ? "pushState" : "replaceState";
    window.history[method]({ madzoneBuilder: target }, "");
    const heading = next === "map" ? "builder-map-tab" : next === "stage" ? "builder-stage-step" : next === "preview" ? "builder-run-heading"
      : next === "route" ? "builder-route-title" : "builder-announcement-step";
    const top = next === "route" ? routeScroll.current : 0;
    if (changed) screenFocus.current = { heading, top, field };
    else if (field) requestAnimationFrame(() => focusBuilderScreen(builderScroller(body.current), heading, top, field));
    setPanel(next);
    setSelected(id);
    setTab(section);
    setAnnouncementStep(nextAnnouncement);
    setPreviewFrom(origin);
    setStageMenu(false);
  }

  function openAnnouncement(step: AnnouncementStep, field?: string) {
    navigate("announcement", selected, tab, previewFrom, step, field);
  }

  function openStage(id: string, section: StageTab = "task") {
    navigate("stage", id, section);
  }

  function createPlannedCodes(id?: string, confirmed = false) {
    if (busy || readOnly) return;
    if (!confirmed && codePlans.some(plan => (!id || id === plan.stage.id) && plan.remove.length)) {
      setReconcileScope(id);
      setDialog("reconcile");
      return;
    }
    draft.edit(value => {
      const result = fillCodePlan(value, id);
      setError(result.error ?? "");
      if (result.added || result.removed) {
        setIssues([]);
        setAnnouncement(result.removed ? `Убрано кодов: ${result.removed}. Добавлено: ${result.added}.` : `Добавлено кодов: ${result.added}`);
      }
      return result.payload;
    });
  }

  function openCodeSheet(id?: string) {
    setCodeScope(id);
    setDialog("codes");
  }

  function updateRoute(stages: BuilderStage[]) {
    // Keep generated numbers in sync when inserting or moving stops. Preserve custom titles.
    const previous = new Map(payload.stages.map((item, index) => [item.id, `Этап ${index + 1}`]));
    update({ stages: stages.map((item, index) => item.locationId && item.title === previous.get(item.id)
      ? { ...item, title: `Этап ${index + 1}` } : item) });
  }

  function addStage(kind: "location" | "stop" | ClockGate) {
    if (busy || readOnly || payload.stages.length >= 99) return;
    const value = newBuilderStage();
    if (kind === "start" || kind === "pause") {
      value.clockGate = kind;
      value.title = kind === "start" ? "Запуск часов" : "Пауза в очереди";
      value.task = kind === "start" ? "Введи код, когда экипаж готов продолжить." : "Введи код, чтобы остановить часы экипажа.";
      value.answers = [""];
      delete value.completion;
    } else {
      value.title = kind === "location" ? "Локация" : "Остановка";
      value.answers = kind === "location" ? [""] : [];
    }
    if (kind === "stop") {
      const taken = new Set(used);
      for (let index = 0; index < 3; index += 1) {
        const code = generateBuilderCode(taken);
        taken.add(code);
        value.codes.push({ value: code, difficulty: "A", isBonus: false, camouflaged: false });
      }
    }
    const firstStart = kind === "start" && !payload.stages.some(item => item.clockGate);
    updateRoute(firstStart ? [value, ...payload.stages] : [...payload.stages, value]);
    if (fromMap) setMapView(view => ({ ...view, expanded: value.id }));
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
    updateRoute(stages);
    setAnnouncement(`Этап ${item.title || current + 1} перемещён на позицию ${target + 1}.`);
  }

  function duplicateStage() {
    if (!stage || readOnly || busy || payload.stages.length >= 99) return;
    const taken = new Set(used);
    const copy: BuilderStage = {
      ...stage, id: crypto.randomUUID(), title: `${(stage.title || "Этап").slice(0, 92)} · копия`,
      story: undefined,
      hints: stage.hints?.map(hint => ({ ...hint, id: hint.media ? hint.id : crypto.randomUUID() })),
      codes: stage.codes.map(code => {
        const value = generateBuilderCode(taken, code.value.length);
        taken.add(value);
        return { ...code, value, isShumSignal: undefined };
      }),
    };
    const stages = [...payload.stages];
    stages.splice(stagePosition + 1, 0, copy);
    updateRoute(stages);
    if (fromMap) setMapView(view => ({ ...view, expanded: copy.id }));
    openStage(copy.id);
    setAnnouncement(stage.story?.length ? "Этап скопирован без предметов. Коды обновлены." : "Этап продублирован. Для копии выпущены новые коды.");
  }

  function removeStage() {
    if (!stage) return;
    const stages = payload.stages.filter(value => value.id !== stage.id);
    setUploadErrors(current => current.filter(key => !key.startsWith(`${stage.id}/`)));
    updateRoute(stages);
    modal.current?.close();
    if (fromMap) setMapView(view => ({ ...view, expanded: "" }));
    navigate(fromMap ? "map" : "route", stages[Math.min(stagePosition, stages.length - 1)]?.id);
  }

  function focusIssue(issue: BuilderIssue) {
    modal.current?.close();
    if (issue.step) {
      const section = ["stage-completion", "stage-skips", "stage-penalty", "stage-surrender"].includes(issue.field) ? "completion"
        : issue.field === "stage-codes" ? "codes" : issue.field === "stage-hint" ? "hint"
        : ["stage-point", "stage-coordinates", "stage-answer", "stage-solution"].includes(issue.field) ? "point" : "task";
      navigate("stage", issue.step, section, previewFrom, announcementStep, `${issue.step}-${issue.field}`);
    } else if (issue.field === "stages") navigate("route", selected, tab, previewFrom, announcementStep, "stages");
    else openAnnouncement(scheduleFields.includes(issue.field) ? "schedule" : ["minPlayers", "maxPlayers"].includes(issue.field)
      ? "options" : issue.field === "intro" ? "intro" : "details", issue.field);
  }

  async function checkRoute(publish: boolean) {
    setError("");
    setIssues([]);
    setCheckedVersion(undefined);
    if (problems.length) { setDialog("issues"); return; }
    if (uploads.length || uploadErrors.length) {
      setError("Заверши загрузку вложений или убери неудавшиеся файлы перед проверкой.");
      return;
    }
    setChecking(true);
    try {
      const result = await checkSavedRoute(scenario.id, draft.flush, payload.stages);
      if ("issue" in result) {
        setIssues([result.issue]);
        setDialog("issues");
      } else if ("error" in result) {
        if (result.conflict) draft.markConflict();
        setError(result.error);
      } else if (publish) {
        setCheckedVersion(result.version);
        setDialog("publication");
      } else setAnnouncement("Маршрут прошёл проверку");
    } finally { setChecking(false); }
  }

  async function saveDraft() {
    setError("");
    setAnnouncement("");
    setManualSave(true);
    try {
      await draft.flush();
    } catch (reason) {
      unstable_rethrow(reason);
      setError("Не удалось сохранить маршрут. Проверь связь и повтори.");
    } finally {
      setManualSave(false);
    }
  }

  async function sendRoute() {
    if (checkedVersion === undefined || publishing) return;
    setError("");
    setAnnouncement("");
    setPublishing(true);
    try {
      const failure = await sendCheckedRoute(scenario.id, draft.flush, checkedVersion);
      if (failure) {
        setError(failure.error);
        if (failure.conflict) draft.markConflict();
      } else {
        setSubmitted(true);
        setAnnouncement("Маршрут отправлен на согласование.");
      }
    } finally {
      setPublishing(false);
      setCheckedVersion(undefined);
      modal.current?.close();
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
  const pageTitle = panel === "stage" ? "Маршрут" : panel === "preview" ? "Прогон" : "Конструктор";
  const date = payload.startsAt ? new Date(payload.startsAt + ":00Z") : undefined;
  const displayDate = date && !Number.isNaN(date.valueOf())
    ? new Intl.DateTimeFormat("ru", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(date) : undefined;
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
  const addDisabledReason = readOnly ? "Маршрут открыт только для просмотра."
    : payload.stages.length >= 99 ? "В маршруте уже 99 этапов."
      : busy ? "Дождись завершения операции в редакторе."
        : !nowOnline ? "Нет связи. Добавить точку можно после подключения."
          : !canSend || draft.status === "retry" ? saveMessages[draft.status] : undefined;
  const reviewNote = resolved ? resolved.reviewNote : scenario.reviewNote;
  const reviewPosition = Number(reviewNote?.match(/^Этап (\d{1,2})\. /)?.[1]);
  const reviewStage = routeStatus === "changes_requested" ? initial.stages[reviewPosition - 1] : undefined;
  const reviewTarget = reviewStage && payload.stages.find(item => item.id === reviewStage.id);
  const openPreview = () => { if (panel !== "preview") navigate("preview", selected, tab, panel); };
  const closePreview = () => navigate(previewFrom);
  const guard = (event: { preventDefault(): void }) => { if (!handleLeave()) event.preventDefault(); };

  const returnToRoute = () => navigate(fromMap ? "map" : "route");
  const backControl = panel === "stage" || panel === "preview"
    ? <button className="mz-back" type="button" aria-label={panel === "stage" ? "К этапам" : "К редактору"}
        onClick={() => panel === "stage" ? returnToRoute() : closePreview()}><ArrowLeft />Назад</button>
    : <Link className="mz-back" href="/operations/builder" aria-label="К играм организатора" onNavigate={guard}><ArrowLeft />Назад</Link>;

  return <main className="builder builder-app" id="main" data-panel={panel} ref={shell}>
    <nav className="builder-rail" aria-label="Игры организатора">
      <Link href="/operations/builder" className="builder-brand" aria-label="MADZONE · Конструктор" onNavigate={guard}>
        <Image src="/brand/monogram.webp" alt="" width={40} height={30} />
      </Link>
      <Link href="/operations/builder" aria-current="true" onNavigate={guard}><LayoutGrid /><span>Игры</span></Link>
      <WorkspaceLink href="/operations" onNavigate={guard}><Route /><span>Диспетчерская</span></WorkspaceLink>
      {canManageCities && <WorkspaceLink href="/operations/admin" onNavigate={guard}><MapPin /><span>Города</span></WorkspaceLink>}
      <WorkspaceLink href="/account" onNavigate={guard}><UserRound /><span>Профиль</span></WorkspaceLink>
    </nav>

    <div className="builder-scroll" ref={body}>
    <header className="builder-top">
      <div className="builder-mobile-top">
        {backControl}
        <div className="builder-breadcrumb">
          <span aria-hidden="true">/</span>
          <Link href="/operations/builder" onNavigate={guard}>Конструктор</Link><span aria-hidden="true">/</span><span>{title}</span>
        </div>
        <span><strong id="builder-preview-title" tabIndex={-1}>{pageTitle}</strong>
          <small>{panel === "stage" || panel === "preview" ? title : "Игры организатора"}</small></span>
      </div>
      <WorkspaceLink className="builder-avatar" href="/account" aria-label={`Профиль · ${playerName}`} onNavigate={guard}>
        {playerName.split(/[\s_-]+/).slice(0, 2).map(part => part.charAt(0).toUpperCase()).join("")}
      </WorkspaceLink>
    </header>

    <div className="builder-heading">
      <header className="builder-title">
        <div><h1 tabIndex={-1}>{title}</h1><p className="builder-muted">{city.name} · {kindLabel} · <span className="builder-desktop-count">{count}</span>
          <span className="builder-mobile-state">{builderStatus[routeStatus]}</span></p></div>
        <span className="builder-state" data-published={routeStatus === "published"}>{builderStatus[routeStatus]}</span>
      </header>
      <nav className="builder-tabs" aria-label="Разделы черновика">
        <button type="button" aria-pressed={panel === "announcement"} onClick={() => navigate("announcement")}>Анонс</button>
        <button type="button" aria-pressed={panel === "route" || (panel === "stage" && !fromMap)} onClick={() => navigate("route")}>Маршрут · {payload.stages.length}</button>
        <button type="button" id="builder-map-tab" aria-pressed={panel === "map" || (panel === "stage" && fromMap)}
          onClick={() => navigate("map")}><Workflow size={16} aria-hidden="true" />Карта сюжета</button>
        <button type="button" aria-pressed={panel === "preview"} onClick={openPreview}>Прогон</button>
      </nav>
    </div>

    {(routeStatus === "changes_requested" || routeStatus === "rejected") && reviewNote && panel !== "preview"
      && (panel !== "stage" || stage?.id === reviewTarget?.id) && <aside className="builder-review-note" aria-label="Замечание проверяющего">
      <div><strong>{routeStatus === "rejected" ? "Причина отказа" : "Замечание проверяющего"}</strong><p>{reviewNote}</p></div>
      {reviewTarget && panel !== "stage" && <button type="button" className="builder-secondary"
        onClick={() => openStage(reviewTarget.id)}>К этапу<ArrowRight size={16} aria-hidden="true" /></button>}
    </aside>}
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
      {panel === "map" && <RouteMap payload={payload} issues={visibleIssues} busy={busy} readOnly={readOnly}
        view={mapView} update={patch => setMapView(current => ({ ...current, ...patch }))}
        add={() => setDialog("template")} move={moveStage} intro={() => openAnnouncement("intro")}
        preview={openPreview} focusIssue={focusIssue} uploads={uploadErrors}
        open={(id, section, field) => {
          setMapView(view => ({ ...view, expanded: id }));
          navigate("stage", id, section, previewFrom, announcementStep, field);
        }} />}
      <aside className="builder-sidebar" aria-labelledby="builder-stage-list">
        {panel === "route" && <FlowHeading id="builder-route-title" title="Собери маршрут" scene="route"
          tip="Добавь этапы в порядке прохождения. Порядок можно изменить в меню этапа или перетаскиванием на компьютере." />}
        <div className="builder-section-row">
          <h2 id="builder-stage-list">Этапы</h2>
          {panel === "route" ? <BuilderAtlas city={city.slug} addDisabledReason={addDisabledReason}
            addedIds={payload.stages.flatMap(item => item.locationId ? [item.locationId] : [])}
            onAdd={location => {
              if (addDisabledReason || !navigator.onLine || location.city !== city.slug) return;
              draft.edit(value => appendLocation(value, city.slug, location));
              setIssues([]);
            }} /> : <span className="builder-muted">{count}</span>}
        </div>
        <ol className="builder-stage-list" id="stages" tabIndex={-1}>
          {payload.stages.map((value, index) => {
            const invalid = stageIssues.has(value.id) || uploadErrors.some(key => key.startsWith(`${value.id}/`));
            return <li key={value.id} data-selected={previewStage?.id === value.id}
              data-dragging={dragged === value.id || undefined}
              data-insert={dragged && dropTarget === value.id && dragged !== value.id
                ? (index < payload.stages.findIndex(item => item.id === dragged) ? "before" : "after") : undefined}
              draggable={!readOnly && !busy} onDragStart={event => {
                event.dataTransfer.setData("text/plain", value.id);
                event.dataTransfer.effectAllowed = "move";
                setDragged(value.id);
              }} onDragEnd={() => { setDragged(undefined); setDropTarget(undefined); }} onDragOver={event => {
                if (!readOnly && !busy && dragged) {
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  if (dropTarget !== value.id) setDropTarget(value.id);
                }
              }} onDragLeave={event => {
                if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDropTarget(undefined);
              }} onDrop={event => {
                event.preventDefault();
                setDropTarget(undefined);
                if (!dragged || busy || readOnly) return;
                moveStage(dragged, index - payload.stages.findIndex(item => item.id === dragged));
                setDragged(undefined);
              }}>
              <button type="button" className="builder-stage-open" onClick={() => openStage(value.id, value.id === selected ? tab : "task")}
                aria-current={previewStage?.id === value.id ? "step" : undefined}>
                {!readOnly && <GripVertical className="builder-grip" aria-hidden="true" />}
                <span className="builder-order">{String(index + 1).padStart(2, "0")}</span>
                <span className="builder-stage-name"><strong>{value.title || "Без названия"}</strong>
                  {value.locationId && value.pointLabel && <small className="builder-atlas-label">{value.pointLabel}</small>}
                  <small>{stageType(value)}{value.codes.length > 0 && ` · Кодов: ${value.codes.length}`}
                    {Boolean(value.story?.length) && ` · Предметов: ${value.story?.length}`}</small></span>
                {invalid ? <AlertTriangle className="builder-stage-warning" size={15} aria-label="Есть замечания" />
                  : <><Check className="builder-desktop-count" size={15} aria-label="Готов" />
                    <ChevronRight className="builder-mobile-state" size={15} aria-hidden="true" /></>}
              </button>
            </li>;
          })}
        </ol>
        {!payload.stages.length && <p className="builder-muted builder-empty">В маршруте пока нет этапов.</p>}
        {!readOnly && <button className="builder-secondary builder-add-button" type="button"
          ref={addStageTrigger} disabled={busy || payload.stages.length >= 99} onClick={() => setDialog("template")}><Plus />Добавить этап</button>}
        {payload.stages.some(item => !item.clockGate) && <div className="builder-route-codes">
          <button type="button" className="builder-secondary" onClick={() => openCodeSheet()}>Коды маршрута</button>
          {!readOnly && (routeMissing > 0 || routeHasSurplus) && <button type="button" className="builder-secondary"
            disabled={busy} onClick={() => createPlannedCodes()}>
            {routeHasSurplus ? "Сверить коды маршрута" : `Догенерировать по маршруту · ${routeMissing}`}
          </button>}
        </div>}
        <StoryIndex stages={payload.stages} catalog={catalog} readOnly={readOnly}
          open={(id, item) => navigate("stage", id, "task", previewFrom, announcementStep,
            item ? `${id}-stage-story-${item}` : `${id}-stage-story`)} />
      </aside>

      <div className="builder-content builder-announcement-content" hidden={panel !== "announcement"}>
        <FlowSteps label="Шаги анонса" steps={announcementSteps} active={announcementStep} onChange={openAnnouncement} />
        <FlowHeading id="builder-announcement-step" title={currentAnnouncement.title} scene={announcementStep}
          festive={festive && announcementStep === "intro"}
          progress={`Анонс · ${announcementIndex + 1} из ${announcementSteps.length}`} tip={currentAnnouncement.tip} />
        <fieldset className="builder-fields-box" disabled={readOnly || busy}>
          <AnnouncementFields step={announcementStep} payload={payload} update={update} city={city.name} timeZone={city.timeZone}
            draft={scenario.id} linkOptions={linkOptions} publishedLinks={scenario.publishedLinks}
            readOnly={readOnly} setUploadBusy={setUploadBusy} setUploadError={setUploadError} />
        </fieldset>
        {announcementStep !== "card" && <FlowPrompt key={announcementStep} scene={announcementStep} tip={currentAnnouncement.tip} />}
        {announcementStep === "card" && <section className="builder-card-review builder-flow-body" aria-label="Предпросмотр афиши">
          <div className="game-catalog-results">
            <GameCard title={title} image={gameCover(payload).src} status="preview" href="#builder-card-details"
              gameKind={payload.gameKind} mainGame={mainGame}
              date={displayDate ? displayDate + " · " + city.name : city.name} time={payload.startsAt.split("T")[1]} />
          </div>
          <dl id="builder-card-details" className="builder-card-facts">
            <div><dt>Тип игры</dt><dd>{kindLabel}</dd></div>
            {linkedGames.map(game => <div key={game.id}><dt>{isPrequel ? "Основная игра" : "Приквел"}</dt><dd>{game.title}</dd></div>)}
            <div><dt>Формат</dt><dd>{gameFormatLabels[payload.gameFormat ?? "classic"]}</dd></div>
            <div><dt>Рейтинг сезона</dt><dd>{payload.ranked ? "Зачётная игра" : "Вне зачёта"}</dd></div>
            {payload.durationMinutes > 0 && <div><dt>Длительность</dt><dd>{payload.durationMinutes} мин</dd></div>}
            {payload.meetingPoint.trim() && <div><dt>Точка сбора</dt><dd>{payload.meetingPoint}</dd></div>}
            <div><dt>Размер экипажа</dt><dd>{payload.minPlayers === payload.maxPlayers ? payload.minPlayers
              : `${payload.minPlayers}–${payload.maxPlayers}`}</dd></div>
            <div><dt>Этапов</dt><dd>{payload.stages.length}</dd></div>
          </dl>
          {payload.summary.trim() && <p className="builder-card-summary">{payload.summary.trim()}</p>}
          <GamePreparation territory={payload.territory} equipment={payload.equipment} />
          <FlowPrompt scene={announcementStep} tip={currentAnnouncement.tip} />
        </section>}
      </div>

      <div className="builder-content builder-stage-content" hidden={panel !== "stage"}>
        {previewStage ? <>
          <div className="builder-stage-heading">
            <div className="builder-stage-copy">
              <p className="builder-eyebrow">Этап {String(stagePosition + 1).padStart(2, "0")}
                <span className="builder-mobile-state"> / {String(payload.stages.length).padStart(2, "0")}</span></p>
              <h2 id="builder-active-stage" tabIndex={-1}>{previewStage.title || "Этап без названия"}</h2>
              <p className="builder-muted builder-mobile-state">{stageType(previewStage)}</p>
            </div>
            <div className="builder-stage-tools">
              <button type="button" className="builder-icon builder-stage-preview" aria-label="Прогон этапа"
                title="Прогон этапа" onClick={openPreview}><Eye aria-hidden="true" /></button>
              {!readOnly && <div className="builder-stage-menu">
                <button type="button" className="builder-icon" aria-label="Действия с этапом" aria-expanded={stageMenu}
                  onClick={() => setStageMenu(!stageMenu)}><MoreHorizontal /></button>
                {stageMenu && <div className="builder-popover">
                  <button type="button" className="builder-text"
                    disabled={busy || payload.stages.length >= 99 || Boolean(stage && uploads.some(key => key.startsWith(`${stage.id}/`)))}
                    onClick={duplicateStage}><Copy size={16} aria-hidden="true" />{stage?.story?.length ? "Копировать без предметов" : "Дублировать этап"}</button>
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
          </div>
          {!previewStage.clockGate && <FlowSteps label="Шаги этапа" steps={stageSteps} active={tab} onChange={value => openStage(previewStage.id, value)} />}
          {previewStage.clockGate ? <FlowHeading id="builder-stage-step" title={clockGateLabels[previewStage.clockGate]} scene="task"
            tip={previewStage.clockGate === "pause"
              ? "Поставь после паузы этап запуска. Экипаж введёт второй код, когда подойдёт его очередь."
              : "В начале маршрута экипаж запустит часы этим кодом. После паузы код продолжит отсчёт."} />
            : <FlowHeading id="builder-stage-step" title={currentStageStep.title} scene={tab}
              progress={`Настройка · ${stageStepIndex + 1} из ${stageSteps.length}`} tip={currentStageStep.tip} />}
          {payload.stages.filter(value => value.id === previewStage.id ||
            [...uploads, ...uploadErrors].some(key => key.startsWith(`${value.id}/`))).map(value => (
            <fieldset key={value.id} className="builder-fields-box" hidden={value.id !== previewStage.id} disabled={readOnly || busy}>
              <StageFields stage={value} tab={tab} update={patch => updateStage(value.id, patch)}
                storyEditor={<StoryEditor stage={value} catalog={catalog} draft={scenario.id} readOnly={readOnly}
                  used={used} issues={problems} update={story => updateStage(value.id, { story })}
                  changeMedia={(id, asset) => changeStoryMedia(value.id, id, asset)}
                  setUploadBusy={setUploadBusy} setUploadError={setUploadError} />}
                signalStage={signalStage} markSignal={(index, enabled) =>
                  update({ stages: setShumSignal(payload.stages, value.id, index, enabled) })}
                generate={() => createPlannedCodes(value.id)} openCodeSheet={() => openCodeSheet(value.id)}
                draft={scenario.id} readOnly={readOnly} changeMedia={(slot, asset) => changeMedia(value.id, slot, asset)}
                changeHintMedia={(id, asset) => changeHintMedia(value.id, id, asset)}
                changeChannelMedia={(id, asset) => changeChannelMedia(value.id, id, asset)}
                setUploadBusy={setUploadBusy} setUploadError={setUploadError} duplicates={duplicates} />
            </fieldset>
          ))}
          {readOnly && tab === "codes" && <button type="button" className="builder-secondary"
            onClick={() => openCodeSheet(previewStage.id)}>Список кодов</button>}
          {!previewStage.clockGate && <FlowPrompt key={`${previewStage.id}/${tab}/prompt`} scene={tab} tip={currentStageStep.tip} />}
        </> : <p className="builder-muted">Добавь этап, чтобы начать собирать маршрут.</p>}
      </div>

      {panel === "preview" && <DraftRun draft={scenario.id} payload={payload} uploads={[...uploads, ...uploadErrors]}
        startAt={previewFrom === "stage" ? stagePosition : 0} />}
    </div>

    </div>
    <div className="builder-dock">
      <div className="builder-dock-meta">
        <div className="builder-dock-status" role="status" data-state={!nowOnline || dirty || uploadErrors.length ? "waiting" : "saved"}>
          <span>{status}</span>{announcement && announcement !== status && <small>{announcement}</small>}
        </div>
        {!readOnly && panel !== "preview" && <button type="button" className="builder-issues-trigger"
          aria-label={visibleIssues.length ? `Замечания к игре · ${visibleIssues.length}` : "Замечания к игре"}
          aria-haspopup="dialog" title="Замечания к игре"
          data-attention={visibleIssues.length > 0} onClick={() => setDialog("issues")}>
          {visibleIssues.length ? <AlertTriangle aria-hidden="true" /> : <Check aria-hidden="true" />}
          {visibleIssues.length > 0 && <span>{visibleIssues.length}</span>}
        </button>}
      </div>
      <div className="builder-dock-actions">
        {panel === "preview" ? <button className="builder-secondary" type="button" onClick={closePreview}><ArrowLeft />К редактору</button>
          : panel === "announcement" ? <>
            {announcementIndex > 0 && <button type="button" aria-label="Назад по шагам" className="builder-secondary builder-step-back"
              onClick={() => openAnnouncement(announcementSteps[announcementIndex - 1].value)}><ArrowLeft /><span>Назад</span></button>}
            <button type="button" className="builder-primary" onClick={() => {
              const next = announcementSteps[announcementIndex + 1];
              if (next) openAnnouncement(next.value);
              else navigate("route");
            }}>{announcementStep === "card" ? "К маршруту" : "Далее"}<ArrowRight /></button>
          </> : panel === "stage" && previewStage?.clockGate ?
            <button type="button" className="builder-primary" onClick={returnToRoute}>К маршруту<ArrowRight /></button>
          : panel === "stage" ? <>
            <button type="button" className="builder-secondary builder-step-back" aria-label={stageStepIndex ? "Назад по шагам" : "К этапам"}
              onClick={() => {
                if (stageStepIndex && stage) openStage(stage.id, stageSteps[stageStepIndex - 1].value);
                else returnToRoute();
              }}><ArrowLeft /><span>{stageStepIndex ? "Назад" : "К этапам"}</span></button>
            <button type="button" className="builder-primary" onClick={() => {
              const next = stageSteps[stageStepIndex + 1];
              if (next && stage) openStage(stage.id, next.value);
              else returnToRoute();
            }}>{tab === "hint" ? "К маршруту" : "Далее"}<ArrowRight /></button>
          </> : routeStatus === "pending" && reviewPath ? <Link href={reviewPath} className="builder-primary" prefetch={false}>
            Открыть согласование<ArrowRight />
          </Link> : readOnly && gameId && routeStatus === "published" ? <>
            <WorkspaceLink className="builder-secondary" href={`/operations/${gameId}`} onNavigate={guard}>Пульт игры</WorkspaceLink>
            <Link className="builder-primary" href={`/games/${gameId}`}>Открыть анонс<ArrowRight /></Link>
          </> : readOnly ? <button className="builder-secondary" type="button" onClick={openPreview}><Eye />Прогон</button> : <>
            <button type="button" disabled={busy || !canSend} className="builder-secondary"
              onClick={() => void checkRoute(false)}><Check />Проверить</button>
            <button type="button" disabled={busy || !canSend || quotaBlocked || Boolean(uploads.length || uploadErrors.length)} className="builder-primary"
              onClick={() => void checkRoute(true)}>На согласование<ArrowRight /></button>
          </>}
      </div>
      {!readOnly && panel !== "preview" && dirty && canSend && <button type="button" disabled={busy || manualSave}
        className="builder-text builder-save-draft" onClick={() => void saveDraft()}>Сохранить</button>}
    </div>

    <dialog ref={modal} className={dialog === "codes" ? "builder-dialog builder-code-sheet-dialog" : "builder-dialog"}
      aria-labelledby="builder-dialog-title" onClose={() => {
        if (dialog === "template" && addStageTrigger.current?.getClientRects().length) {
          addStageTrigger.current.focus({ preventScroll: true });
        } else if (dialog === "template" && panel === "map") {
          document.getElementById("map-add-stage")?.focus({ preventScroll: true });
        }
        setDialog(undefined);
      }}
      aria-busy={publishing || undefined} data-swipe-sheet="" data-confirmation={["publication", "remove", "reconcile"].includes(dialog ?? "") || undefined}
      onCancel={event => { if (publishing) event.preventDefault(); }}>
      {dialog !== "publication" && dialog !== "remove" && dialog !== "reconcile" && <div className="sheet-grip" data-sheet-grip="" aria-hidden="true" />}
      {dialog === "codes" && <BuilderCodeSheet allowLegacy={!!gameId && readOnly} stages={payload.stages} initialStage={codeScope} title={title}
        close={() => modal.current?.close()} />}
      {dialog === "template" && <>
        <h2 id="builder-dialog-title">Новый этап</h2>
        <p>Выбери тип. Настройки можно изменить позже.</p>
        <div className="builder-dialog-list">
          <button type="button" onClick={() => { modal.current?.close(); addStage("stop"); }}>
            <MapPin /><span><strong>Короткая остановка</strong><small>Точка сразу открыта, поиск кодов</small></span><ChevronRight />
          </button>
          <button type="button" onClick={() => { modal.current?.close(); addStage("location"); }}>
            <Route /><span><strong>Локация с загадкой</strong><small>Сначала ответ, затем точка и коды</small></span><ChevronRight />
          </button>
          <button type="button" onClick={() => { modal.current?.close(); addStage("start"); }}>
            <Play /><span><strong>Заглушка · запуск</strong><small>Код запускает или продолжает часы экипажа</small></span><ChevronRight />
          </button>
          <button type="button" onClick={() => { modal.current?.close(); addStage("pause"); }}>
            <Pause /><span><strong>Заглушка · пауза</strong><small>Код останавливает часы экипажа, пока он ждёт</small></span><ChevronRight />
          </button>
        </div>
        <button type="button" className="builder-secondary builder-dialog-wide" onClick={() => modal.current?.close()}>Отмена</button>
      </>}
      {dialog === "issues" && <>
        <h2 id="builder-dialog-title">Замечания к игре{visibleIssues.length ? ` · ${visibleIssues.length}` : ""}</h2>
        <p>{visibleIssues.length ? "Выбери замечание, чтобы перейти к нужному полю."
          : "В черновике нет замечаний. Перед отправкой маршрут ещё проверит сервер."}</p>
        <div className="builder-dialog-list">
          {visibleIssues.map((issue, index) => {
            const order = issue.step ? payload.stages.findIndex(value => value.id === issue.step) : -1;
            return <button key={index} type="button" onClick={() => focusIssue(issue)}>
              <AlertTriangle /><span><strong>{order >= 0 ? `Этап ${String(order + 1).padStart(2, "0")} · ${payload.stages[order].title || "Без названия"}`
                : issue.field === "stages" ? "Маршрут" : "Анонс"}</strong><small>{issue.message.replace(/^Этап \d+\. /, "")}</small></span><ChevronRight />
            </button>;
          })}
        </div>
        <button type="button" className="builder-secondary builder-dialog-wide" onClick={() => modal.current?.close()}>Закрыть</button>
      </>}
      {dialog === "reconcile" && <>
        <h2 id="builder-dialog-title">Обновить список кодов?</h2>
        <p>Эти коды сверх плана исчезнут из черновика и выгрузки. Если список уже распечатан, напечатай его снова.</p>
        <ul className="builder-code-removals">
          {codeRemovals.map(({ stage, rows }) => <li key={stage.id}>
            <strong>{stage.title || "Этап без названия"}</strong>
            {rows.filter(row => row.remove.length).map(row => <span key={row.category}>
              Класс {row.category} · {row.remove.map(index => stage.codes[index].value).join(", ")}
            </span>)}
          </li>)}
        </ul>
        <div className="builder-dialog-actions">
          <button type="button" className="builder-secondary" onClick={() => modal.current?.close()}>Отмена</button>
          <button type="button" className="builder-primary" disabled={busy || readOnly || !codeRemovals.length} onClick={() => {
            createPlannedCodes(reconcileScope, true);
            modal.current?.close();
          }}>Обновить коды</button>
        </div>
      </>}
      {dialog === "publication" && <>
        <h2 id="builder-dialog-title">Отправить маршрут на согласование?</h2>
        <p>{title} · {city.name} · {kindLabel}{selectedLink &&
          (isPrequel ? ` к игре «${selectedLink.title}»` : ` · Приквел «${selectedLink.title}»`)}</p>
        <div className="builder-dialog-list builder-publish-list">
          <div><Check /><span><strong>{count}</strong><small>Маршрут прошёл серверную проверку</small></span><span className="builder-success">Готово</span></div>
          <div><File /><span><strong>Версия {checkedVersion}</strong><small>Командование увидит проверенную версию маршрута</small></span></div>
        </div>
        <p className="builder-warning"><AlertTriangle size={18} />Регистрация откроется после одобрения.</p>
        <div className="builder-dialog-actions">
          <button type="button" className="builder-secondary" disabled={publishing} onClick={() => modal.current?.close()}>Отмена</button>
          <button type="button" className="builder-primary" disabled={publishing || checkedVersion === undefined} onClick={() => void sendRoute()}><ArrowRight />
            {publishing ? "Отправляем…" : "Отправить на согласование"}</button>
        </div>
      </>}
      {dialog === "remove" && <>
        <h2 id="builder-dialog-title">Удалить этап?</h2>
        <p>{stage?.title || "Этап без названия"} исчезнет из черновика.</p>
        {!!stage?.story?.length && <p>Вместе с этапом удалятся его предметы ({stage.story.length}).
          Если они входят в комплекты на других этапах, выбери для них замену.</p>}
        <div className="builder-dialog-actions">
          <button type="button" className="builder-secondary" onClick={() => modal.current?.close()}>Отмена</button>
          <button type="button" className="builder-danger" onClick={removeStage}><Trash2 />Удалить этап</button>
        </div>
      </>}
    </dialog>
  </main>;
}
