"use client";
import type { StoryEntry } from "@/lib/live-game-room";
import { StoryInventory } from "@/components/story-inventory";
import { ChannelPreview } from "@/components/second-channel";
import { channelScript } from "@/lib/second-channel";
import { defaultStageCompletion } from "@/lib/game-builder";

import { AlertTriangle, ArrowRight, Check, Lightbulb, MapPin, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useDialogMotion } from "@/components/use-dialog-motion";
import { GameMediaPlayer } from "@/components/game-media-player";
import { CrewClock, GameTimer, StageSegments } from "@/components/game-parts";
import { SelectField } from "@/components/select-field";
import { isGameCode, normalizeRoomCode } from "@/lib/game-code";
import { builderCodeClass, builderMapUrl, cleanBuilderCode, codeClasses, legacyCodeClasses, surrenderPenalty,
  type BuilderMediaAsset, type BuilderPayload, type BuilderStage, type StageCompletion } from "@/lib/game-builder";
import { timeOnRoute } from "@/lib/game-results";
import { draftMediaUrl } from "@/lib/game-media";
import { riddleMatches, validRiddleAnswer } from "@/lib/game-riddle";
import { FlowHeading, ShumGuide } from "./builder-flow";

function PreviewClock({ duration, onExpire }: { duration: number; onExpire: (expired: boolean) => void }) {
  const [remaining, setRemaining] = useState(duration);
  useEffect(() => {
    const deadline = Date.now() + duration * 1000;
    const interval = window.setInterval(() => {
      const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemaining(seconds);
      if (!seconds) {
        clearInterval(interval);
        onExpire(true);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [duration, onExpire]);
  return <GameTimer seconds={remaining} />;
}

function PreviewHint({ draft, delay, text, media, label }: {
  draft: string; delay: number; text: string; media?: BuilderMediaAsset; label: string;
}) {
  const [remaining, setRemaining] = useState(delay);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (delay <= 0) return;
    const deadline = Date.now() + delay * 1000;
    const interval = window.setInterval(() => {
      const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemaining(seconds);
      if (!seconds) clearInterval(interval);
    }, 1000);
    return () => clearInterval(interval);
  }, [delay]);
  return <div className="builder-preview-hint">
    <button className="builder-hint-control" type="button" disabled={remaining > 0} aria-expanded={open} onClick={() => setOpen(!open)}>
      <Lightbulb size={17} aria-hidden="true" />
      <span><strong>{label}</strong><small>{remaining > 0
        ? `Откроется через ${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`
        : open ? "Скрыть" : "Открыть"}</small></span>
    </button>
    {open && text && <p>{text}</p>}
    {open && media && <GameMediaPlayer key={media.id} asset={media}
      url={draftMediaUrl(draft, media.id)} label={label} />}
  </div>;
}

function CompletionPreview({ rule, found, total, closeStage, channelPending }: {
  channelPending: boolean;
  rule: StageCompletion; found: number; total: number; closeStage: (penaltySeconds: number) => void;
}) {
  const confirmation = useRef<HTMLDialogElement>(null);
  useDialogMotion(confirmation);
  const [action, setAction] = useState<"skip" | "surrender">("skip");
  const [skipped, setSkipped] = useState(0);
  const [remaining, setRemaining] = useState<number | null>(() =>
    rule.surrenderAfterMinutes === null ? null : rule.surrenderAfterMinutes * 60);
  const target = rule.threshold ?? total;
  const thresholdMet = target > 0 && found + skipped >= target;
  const ready = thresholdMet && !channelPending;
  const skippedPenalty = skipped * rule.skipPenaltyMinutes * 60;
  const timerPenalty = surrenderPenalty((rule.surrenderAfterMinutes ?? 0) * 60, target,
    channelPending ? Math.min(found + skipped, target - 1) : found + skipped);
  useEffect(() => {
    if (rule.surrenderAfterMinutes === null) return;
    const deadline = Date.now() + rule.surrenderAfterMinutes * 60_000;
    const timer = window.setInterval(() => {
      const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemaining(seconds);
      if (!seconds) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [rule.surrenderAfterMinutes]);
  const canSkip = !thresholdMet && skipped < rule.skipLimit;
  function ask(next: "skip" | "surrender") {
    setAction(next);
    confirmation.current?.showModal();
  }
  function confirm() {
    if (!confirmation.current?.open || ready) return;
    confirmation.current.close();
    if (action === "skip" && canSkip) setSkipped(skipped + 1);
    if (action === "surrender" && remaining === 0) closeStage(skippedPenalty + timerPenalty);
  }
  return <section className="builder-run-completion" aria-label="Сдача локации">
    <div className="builder-section-row">
      <span>Для сдачи</span><strong>{Math.min(target, found + skipped)} / {target}</strong>
    </div>
    {skipped > 0 && <p>Сливов использовано: {skipped}. Штраф +{skipped * rule.skipPenaltyMinutes} мин.</p>}
    {channelPending && <p>Для сдачи решите второй канал.</p>}
    {!ready && remaining !== null && remaining > 0 && <p className="builder-muted">
      Можно сдаться через {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}
    </p>}
    {canSkip && <button className="builder-secondary" type="button" aria-haspopup="dialog"
      onClick={() => ask("skip")}>Слить один код<span>+{rule.skipPenaltyMinutes} мин</span></button>}
    {!ready && remaining === 0 && <button className="builder-secondary" type="button" aria-haspopup="dialog"
      onClick={() => ask("surrender")}>Сдаться<span>+{timeOnRoute(timerPenalty)}</span></button>}
    <button className="builder-primary" type="button" disabled={!ready} onClick={() => closeStage(skippedPenalty)}>Сдать локацию</button>
    <dialog ref={confirmation} data-confirmation="" className="builder-dialog" aria-label={action === "skip" ? "Слить один код" : "Сдаться"}>
      <h2>{action === "skip" ? "Слить один код?" : "Сдаться?"}</h2>
      {action === "skip" ? <p>В порог зачтётся один код. Штраф +{rule.skipPenaltyMinutes} мин. Останется сливов — {Math.max(0, rule.skipLimit - skipped - 1)}.</p>
        : <p>Экипаж перейдёт дальше. К зачётному времени добавится +{timeOnRoute(timerPenalty)}.</p>}
      <div className="builder-dialog-actions">
        <button type="button" className="builder-secondary" onClick={() => confirmation.current?.close()}>Отмена</button>
        <button type="button" className="builder-primary" onClick={confirm}>Подтвердить</button>
      </div>
    </dialog>
  </section>;
}

export function DraftPreview({ draft, stage, intro, introMedia, position, total, previousBonuses, discover, inventory, onNext }: {
  discover: (source: string) => void; inventory: StoryEntry[];
  draft: string; stage: BuilderStage; intro?: string; introMedia?: BuilderMediaAsset;
  position: number; total: number; previousBonuses: string[]; onNext: (penalty: number, bonuses: string[]) => void;
}) {
  const [pointOpened, setPointOpened] = useState(false);
  const [found, setFound] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [feedback, setFeedback] = useState("");
  const [continueFromIntro, setContinueFromIntro] = useState(false);
  const [closed, setClosed] = useState(false);
  const [penalty, setPenalty] = useState(0);
  const [bonusInput, setBonusInput] = useState("");
  const [bonusFeedback, setBonusFeedback] = useState("");
  const answerInput = useRef<HTMLInputElement>(null);
  const [continueToCodes, setContinueToCodes] = useState(false);
  const pointHeading = useRef<HTMLHeadingElement>(null);
  const answers = stage.answers ?? [];
  const unlocked = pointOpened || (!stage.riddle?.trim() && !stage.media?.riddle && !answers.length);
  const showIntro = position === 1 && (intro?.trim() || introMedia) && !continueFromIntro && !pointOpened;
  const required = stage.codes.filter(code => !code.isBonus && normalizeRoomCode(code.value));
  const bonuses = stage.codes.filter(code => code.isBonus && normalizeRoomCode(code.value));
  const availableBonuses = [...previousBonuses, ...bonuses.map(code => cleanBuilderCode(code.value))];
  const numericInput = unlocked
    ? [...required.map(code => code.value), ...availableBonuses, ...(stage.story ?? []).map(item => item.code ?? "")]
      .every(value => !/[a-z]/i.test(value))
    : !!stage.clockGate && isGameCode(answers[0]);
  const advance = () => onNext(penalty, availableBonuses.filter(code => !found.includes(code)));
  function acceptPreviousBonus(code: string) {
    if (!previousBonuses.includes(code)) return "Код не подходит.";
    if (found.includes(code)) return "Этот код уже засчитан.";
    setFound(current => [...current, code]);
    if (unlocked) setInput("");
    setBonusInput("");
    return "Бонус с пройденного этапа принят.";
  }
  const progress = required.filter(code => found.includes(cleanBuilderCode(code.value))).length;
  const [channelDone, setChannelDone] = useState(false);
  const requiredChannel = !!stage.channel && channelScript(stage.channel).required;
  const completion = stage.completion ?? (requiredChannel ? defaultStageCompletion : undefined);
  const complete = stage.clockGate || completion ? closed : required.length > 0 && progress === required.length;
  const primaryMedia = stage.media?.[unlocked ? "task" : "riddle"];
  const gis = builderMapUrl("gisUrl", stage.gisUrl);
  const yandex = builderMapUrl("yandexUrl", stage.yandexUrl);
  const hasPoint = Boolean(stage.pointLabel || gis || yandex || stage.latitude !== null && stage.longitude !== null);
  const showPoint = unlocked && hasPoint && !continueToCodes && (!showIntro || pointOpened);
  useEffect(() => {
    if (showPoint) pointHeading.current?.focus({ preventScroll: true });
  }, [showPoint]);
  const point = <>
    {stage.pointLabel && <p className="builder-preview-point"><MapPin aria-hidden="true" />{stage.pointLabel}</p>}
    {stage.latitude !== null && stage.longitude !== null &&
      <p className="builder-muted">{stage.latitude}, {stage.longitude}</p>}
    {(gis || yandex) && <div className="builder-preview-maps">
      {gis && <a className="builder-secondary" href={gis} target="_blank" rel="noopener noreferrer">2ГИС</a>}
      {yandex && <a className="builder-secondary" href={yandex} target="_blank" rel="noopener noreferrer">Яндекс Карты</a>}
    </div>}
  </>;
  return <section className="builder-preview-stage" aria-label="Что видит игрок">
    <div className="builder-preview-progress">
      <div className="builder-section-row"><span>Этап {String(position).padStart(2, "0")} / {String(total).padStart(2, "0")}</span>
        <span className="builder-badge">{stage.clockGate === "pause" ? "Пауза часов" : stage.clockGate === "start" ? "Запуск часов"
          : unlocked ? showIntro ? "Вступление" : showPoint ? "Локация" : "Поиск кодов" : "Загадка"}</span></div>
      <StageSegments steps completed={complete ? position : position - 1} current={position} total={total} label="Маршрут тестового прогона" />
    </div>
    {showIntro && <div>
      <h3>Вступление</h3>
      {intro?.trim() && <p className="builder-preview-intro">{intro}</p>}
      {introMedia && <GameMediaPlayer key={introMedia.id} asset={introMedia} url={draftMediaUrl(draft, introMedia.id)} label="Вступление" />}
      {unlocked && <button type="button" className="builder-primary" onClick={() => setContinueFromIntro(true)}>
        {stage.pointLabel ? "К локации" : "К заданию"}
      </button>}
    </div>}
    {showPoint && <div className="builder-run-point builder-flow-body">
      <h3 ref={pointHeading} tabIndex={-1}>Точка открыта</h3>
      {point}
      <button type="button" className="builder-primary" onClick={() => setContinueToCodes(true)}>К поиску кодов<ArrowRight /></button>
    </div>}
    <div hidden={showPoint || Boolean(showIntro && unlocked)} className="builder-run-task">
    <h3>{stage.title || "Этап без названия"}</h3>
    {stage.clockGate ? <p>{stage.task}</p> : !unlocked ? (stage.riddle && <p>{stage.riddle}</p>) : <>
      {hasPoint && <details className="builder-field-hint"><summary><MapPin size={16} aria-hidden="true" />Локация</summary><div>{point}</div></details>}
      {(stage.task || !primaryMedia) && <p>{stage.task || "Задание ещё пустое."}</p>}
      {stage.channel && !complete && <ChannelPreview key={stage.id} script={stage.channel} draft={draft}
        invite={!showPoint && !showIntro} onSolved={done => {
        setChannelDone(done);
        if (done) discover("channel");
      }} />}
      <p className="builder-preview-count">{progress} / {required.length} обязательных</p>
      {bonuses.length > 0 && <p className="builder-preview-count">
        {bonuses.filter(code => found.includes(cleanBuilderCode(code.value))).length} / {bonuses.length} бонусных
      </p>}
      <ul className="room-code-classes" aria-label="Основные коды по классам">
        {[...codeClasses, ...legacyCodeClasses].map(difficulty => {
          const codes = required.filter(code => builderCodeClass(code) === difficulty);
          return codes.length > 0 && <li key={difficulty}><strong>{difficulty}</strong> {codes.filter(code =>
            found.includes(cleanBuilderCode(code.value))).length} / {codes.length}</li>;
        })}
      </ul>
    </>}
    {primaryMedia && <GameMediaPlayer key={primaryMedia.id} asset={primaryMedia}
      url={draftMediaUrl(draft, primaryMedia.id)} label={unlocked ? "Задание" : "Загадка"} />}
    {complete ? <>
      <p className="builder-success" role="status"><Check aria-hidden="true" />Этап пройден</p>
      {penalty > 0 && <p className="builder-muted">Штраф за этап +{timeOnRoute(penalty)}</p>}
      <button className="builder-primary" type="button" onClick={advance}>
        {position < total ? "Следующий этап" : "Завершить прогон"}<ArrowRight />
      </button>
    </>
      : <form onSubmit={event => {
        event.preventDefault();
        if (!unlocked) {
          if (!validRiddleAnswer(input) || !answers.some(answer => answer.trim() && riddleMatches(answer, input)))
            setFeedback(stage.clockGate ? "Код не подходит." : "Ответ не подходит.");
          else if (stage.clockGate) advance();
          else { discover("open"); setPointOpened(true); setInput(""); setFeedback("Точка открыта."); }
          return;
        }
        const code = cleanBuilderCode(input);
        const secret = normalizeRoomCode(code) && stage.story?.find(item => item.source === "secret" && item.code === code);
        if (secret) {
          discover(secret.id);
          setFeedback(inventory.some(it => it.id === secret.id) ? "Уже в досье." : "Секрет найден. Загляните в досье экипажа.");
          setInput("");
        }
        else if (previousBonuses.includes(code)) setFeedback(acceptPreviousBonus(code));
        else if (!normalizeRoomCode(code) || !stage.codes.some(candidate => cleanBuilderCode(candidate.value) === code)) setFeedback("Код не подходит.");
        else if (found.includes(code)) setFeedback("Этот код уже засчитан.");
        else { setFound([...found, code]); setInput(""); setFeedback("Код принят."); }
      }}>
        <label className="builder-field">{stage.clockGate ? "Код заглушки" : unlocked ? "Код" : "Ответ"}
          <input ref={answerInput} inputMode={numericInput ? "numeric" : "text"}
            autoComplete="off" autoCapitalize="none" spellCheck={false} value={input}
            placeholder={numericInput ? "3–7 цифр" : unlocked || stage.clockGate ? "Введите код" : "Введите ответ"}
            onChange={event => setInput(unlocked ? cleanBuilderCode(event.target.value) : event.target.value)} />
        </label>
        <button type="submit" className="builder-primary">{stage.clockGate === "pause" ? "Поставить часы на паузу"
          : stage.clockGate === "start" ? "Запустить часы" : unlocked ? "Проверить код" : "Проверить ответ"}</button>
        <p className="builder-muted builder-preview-feedback" role="status">{feedback}</p>
        {unlocked && stage.story?.some(item => item.source === "secret") && <details className="builder-field-hint builder-test-values">
          <summary>Подставить секретный код</summary>
          <div>{stage.story.filter(item => item.source === "secret" && item.code).map(item =>
            <button type="button" className="builder-secondary" key={item.id} disabled={inventory.some(it => it.id === item.id)}
              onClick={() => { setInput(item.code!); setFeedback(""); answerInput.current?.focus(); }}>
              <code>{item.code}</code>
            </button>)}</div>
        </details>}
        <details key={unlocked ? "codes" : "answers"} className="builder-field-hint builder-test-values">
          <summary>{unlocked ? "Подставить код из маршрута" : stage.clockGate ? "Подставить код заглушки" : "Подставить ответ из маршрута"}</summary>
          <div>{(unlocked ? stage.codes.map(code => code.value) : answers).filter(value => value.trim()).map((value, index) =>
            <button type="button" className="builder-secondary" key={index} disabled={unlocked && found.includes(cleanBuilderCode(value))}
              onClick={() => { setInput(value); setFeedback(""); answerInput.current?.focus(); }}>
              <code>{value}</code>
            </button>)}</div>
        </details>
      </form>}
    {!unlocked && !complete && previousBonuses.length > 0 && <details className="builder-field-hint">
      <summary>Сдать бонус с предыдущего этапа</summary>
      <form onSubmit={event => { event.preventDefault(); setBonusFeedback(acceptPreviousBonus(bonusInput)); }}>
        <label className="builder-field">Бонусный код
          <input inputMode={availableBonuses.some(value => /[A-Z]/.test(value)) ? "text" : "numeric"} value={bonusInput} onChange={event => setBonusInput(cleanBuilderCode(event.target.value))} />
        </label>
        <button type="submit" className="builder-secondary" disabled={!normalizeRoomCode(bonusInput)}>Проверить бонус</button>
        <p role="status">{bonusFeedback}</p>
      </form>
    </details>}
    {(stage.hint?.trim() || stage.media?.hint) && <PreviewHint draft={draft} label="Подсказка" text={stage.hint}
      delay={stage.hintDelaySeconds ?? 0} media={stage.media?.hint} />}
    {stage.hints?.map((hint, index) => ({ hint, index }))
      .filter(({ hint }) => hint.phase === (unlocked ? "search" : "riddle") && (hint.text.trim() || hint.media))
      .sort((a, b) => a.hint.delaySeconds - b.hint.delaySeconds).map(({ hint, index }) => <PreviewHint key={hint.id}
        draft={draft} label={`Подсказка ${index + 1}`} text={hint.text} delay={hint.delaySeconds} media={hint.media} />)}
    {unlocked && !complete && completion && <CompletionPreview rule={completion} found={progress} channelPending={requiredChannel && !channelDone}
      total={required.length} closeStage={cost => { setPenalty(cost); setClosed(true); }} />}
    </div>
  </section>;
}

export function DraftRun({ draft, payload, startAt, uploads, review = false }: {
  draft: string; payload: BuilderPayload; startAt: number; uploads: string[]; review?: boolean;
}) {
  const [position, setPosition] = useState(Math.max(0, startAt));
  const [run, setRun] = useState(0);
  const [finished, setFinished] = useState(false);
  const [expired, setExpired] = useState(false);
  const [penaltySeconds, setPenaltySeconds] = useState(0);
  const [previousBonuses, setPreviousBonuses] = useState<string[]>([]);
  const [crewTime, setCrewTime] = useState(() => ({ elapsed: 0, runningSince: Date.now() }));
  const [crewSeconds, setCrewSeconds] = useState(0);
  const [inventory, setInventory] = useState<StoryEntry[]>([]);
  function collect(index: number, source: string) {
    const items = payload.stages[index]?.story;
    if (!items?.length) return;
    const foundAt = new Date().toISOString();
    setInventory(previous => {
      const result = [...previous];
      const ids = new Set(previous.map(entry => entry.id));
      let size;
      do {
        size = ids.size;
        for (const item of items) {
          if (ids.has(item.id)) continue;
          if (item.source === "set" ? (item.requires?.length ?? 0) < 2 || !item.requires?.every(id => ids.has(id))
            : item.source === "channel" ? source !== "channel" : item.id !== source) continue;
          ids.add(item.id);
          result.push({ ...item, reveal: undefined, stage: index + 1, foundAt, used: false, usable: !!item.reveal });
        }
      } while (ids.size !== size);
      return result;
    });
  }
  const stage = payload.stages[position];
  const total = payload.stages.length;
  const content = useRef<HTMLDivElement>(null);
  const failed = stage && uploads.some(key => key.startsWith(`${stage.id}/`) || position === 0 && key === `${draft}/intro`);

  const lastGate = payload.stages.slice(0, position).findLast(item => item.clockGate)?.clockGate;
  const waiting = position === 0 && stage?.clockGate === "start";
  const held = lastGate === "pause";
  const clockRunning = !waiting && !held && !finished && !expired;
  const hasCrewClock = payload.stages.some(item => item.clockGate);
  useEffect(() => {
    if (!hasCrewClock || expired) return;
    const tick = () => setCrewSeconds(Math.floor((crewTime.elapsed + (clockRunning ? Date.now() - crewTime.runningSince : 0)) / 1000));
    const timer = window.setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [hasCrewClock, clockRunning, crewTime, expired]);

  function move(next: number, reset = false, jump = false) {
    if (reset || jump) {
      setRun(value => value + 1);
      setExpired(false);
      setPenaltySeconds(0);
      setPreviousBonuses([]);
      setInventory([]);
    } else {
      const nextStage = payload.stages[next];
      if (nextStage && !nextStage.riddle?.trim() && !nextStage.media?.riddle && !nextStage.answers?.length) collect(next, "open");
    }
    const time = Date.now();
    setCrewTime(current => ({
      elapsed: reset || jump ? 0 : current.elapsed + (clockRunning ? time - current.runningSince : 0),
      runningSince: time,
    }));
    setFinished(next >= total);
    if (next < total) setPosition(next);
    requestAnimationFrame(() => {
      content.current?.scrollIntoView({ block: "start" });
      content.current?.focus({ preventScroll: true });
    });
  }

  return <section className="builder-run" aria-labelledby="builder-run-heading">
    <FlowHeading id="builder-run-heading" title="Пройди игру как экипаж" scene="run"
      tip="Введи ответы и коды из черновика. Тестовые попытки не попадут в игру и статистику." />
    {total === 0 ? <p className="builder-muted">Добавь первый этап в маршрут, чтобы начать прогон.</p> : <>
      <div className="builder-run-tools">
        <SelectField className="builder-field" label="Перейти к этапу" value={stage?.id ?? ""} fitTrigger
          onValueChange={value => move(payload.stages.findIndex(item => item.id === value), false, true)}
          options={payload.stages.map((item, index) => ({ value: item.id, label: `${index + 1}. ${item.title || "Без названия"}` }))} />
        <button className="builder-icon builder-restart" type="button" aria-label="Начать прогон с начала" title="Начать прогон с начала"
          onClick={() => move(0, true)}><RotateCcw aria-hidden="true" /></button>
      </div>
      <div className="builder-run-screen builder-flow-body" ref={content} tabIndex={-1} role="region" aria-label="Тестовая игровая комната">
        {!!inventory.length && <StoryInventory entries={inventory} active={!finished && !expired} draft={draft}
          apply={async id => {
            setInventory(entries => entries.map(entry => entry.id === id ? { ...entry, used: true, usable: false,
              reveal: payload.stages[entry.stage - 1]?.story?.find(item => item.id === id)?.reveal } : entry));
            return "ok";
          }} />}
        {expired ? <section className="builder-run-finish">
          <h3>Время вышло</h3>
          <p>Экипаж не финишировал. Прогон остановлен на этапе {position + 1}.</p>
          <button type="button" className="builder-primary" onClick={() => move(0, true)}>Повторить прогон</button>
        </section> : finished ? <section className="builder-run-finish">
          <Check aria-hidden="true" />
          <h3>Прогон завершён</h3>
          {penaltySeconds > 0 && <p>Штрафы за прогон +{timeOnRoute(penaltySeconds)}</p>}
          <p>Можно вернуться к маршруту или пройти игру ещё раз.</p>
          <ShumGuide scene="finish" tip={review ? "Маршрут пройден. Можно вернуться к обзору проверенной версии." : "Маршрут пройден. Теперь можно показать его коменданту."} />
          <button type="button" className="builder-primary" onClick={() => move(0, true)}>Повторить прогон</button>
        </section> : <>
          <PreviewClock key={run} duration={Math.max(0, payload.durationMinutes * 60)} onExpire={setExpired} />
          {hasCrewClock && <CrewClock seconds={waiting ? 0 : crewSeconds} state={waiting ? "waiting" : held ? "held" : "running"} />}
          {failed ? <p className="builder-warning"><AlertTriangle size={18} />Вложение ещё не готово. Проверь загрузку в редакторе.</p>
            : stage && <DraftPreview key={`${run}/${stage.id}`} draft={draft} stage={stage}
              intro={payload.intro} introMedia={payload.introMedia} position={position + 1} total={total}
              discover={source => collect(position, source)} inventory={inventory} previousBonuses={previousBonuses} onNext={(penalty, bonuses) => {
                setPenaltySeconds(current => current + penalty);
                if (payload.lateBonuses) setPreviousBonuses(bonuses);
                move(position + 1);
              }} />}
        </>}
      </div>
    </>}
  </section>;
}
