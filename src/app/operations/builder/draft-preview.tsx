"use client";

import { AlertTriangle, ArrowRight, Check, Lightbulb, MapPin, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { GameMediaPlayer } from "@/components/game-media-player";
import { CrewClock, GameTimer, StageSegments } from "@/components/game-parts";
import { SelectField } from "@/components/select-field";
import { builderCodeClass, builderMapUrl, cleanBuilderCode, codeClasses, legacyCodeClasses,
  type BuilderMediaAsset, type BuilderPayload, type BuilderStage, type StageCompletion } from "@/lib/game-builder";
import { draftMediaUrl } from "@/lib/game-media";
import { riddleMatches, validRiddleAnswer } from "@/lib/game-riddle";
import { FlowHeading, ShumGuide } from "./builder-flow";

function PreviewClock({ duration }: { duration: number }) {
  const [remaining, setRemaining] = useState(duration);
  useEffect(() => {
    const deadline = Date.now() + duration * 1000;
    const interval = window.setInterval(() => setRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000))), 1000);
    return () => clearInterval(interval);
  }, [duration]);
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

function CompletionPreview({ rule, found, total, closeStage }: {
  rule: StageCompletion; found: number; total: number; closeStage: () => void;
}) {
  const [skipped, setSkipped] = useState(0);
  const [remaining, setRemaining] = useState<number | null>(() =>
    rule.surrenderAfterMinutes === null ? null : rule.surrenderAfterMinutes * 60);
  const target = rule.threshold ?? total;
  const ready = target > 0 && found + skipped >= target;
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
  return <section className="builder-fields builder-completion">
    <h3>Сдача локации</h3>
    <p>Порог {Math.min(target, found + skipped)} / {target}</p>
    {skipped > 0 && <p>Сливов использовано: {skipped}. Штраф +{skipped * rule.skipPenaltyMinutes} мин.</p>}
    {!ready && remaining !== null && remaining > 0 && <p className="builder-muted">
      Можно сдаться через {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}
    </p>}
    <button className="builder-primary" type="button" disabled={!ready} onClick={closeStage}>Сдать локацию</button>
    {!ready && skipped < rule.skipLimit && <button className="builder-secondary" type="button"
      onClick={() => setSkipped(skipped + 1)}>Слить один код</button>}
    {!ready && remaining === 0 && <button className="builder-secondary" type="button" onClick={closeStage}>Сдаться</button>}
  </section>;
}

export function DraftPreview({ draft, stage, intro, introMedia, duration, position, total, onNext }: {
  draft: string; stage: BuilderStage; intro?: string; introMedia?: BuilderMediaAsset;
  duration?: number; position: number; total: number; onNext?: () => void;
}) {
  const [pointOpened, setPointOpened] = useState(false);
  const [found, setFound] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [feedback, setFeedback] = useState("");
  const [continueFromIntro, setContinueFromIntro] = useState(false);
  const [closed, setClosed] = useState(false);
  const [continueToCodes, setContinueToCodes] = useState(false);
  const pointHeading = useRef<HTMLHeadingElement>(null);
  const answers = stage.answers ?? [];
  const unlocked = pointOpened || (!stage.riddle?.trim() && !stage.media?.riddle && !answers.length);
  const showIntro = position === 1 && (intro?.trim() || introMedia) && !continueFromIntro && !pointOpened;
  const required = stage.codes.filter(code => !code.isBonus && code.value.length === 5);
  const bonuses = stage.codes.filter(code => code.isBonus && code.value.length === 5);
  const progress = required.filter(code => found.includes(cleanBuilderCode(code.value))).length;
  const complete = stage.clockGate ? closed : stage.completion ? closed : required.length > 0 && progress === required.length;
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
    {duration !== undefined && <PreviewClock key={duration} duration={duration} />}
    <div className="builder-preview-progress">
      <div className="builder-section-row"><span>Этап {String(position).padStart(2, "0")} / {String(total).padStart(2, "0")}</span>
        <span className="builder-badge">{stage.clockGate === "pause" ? "Пауза часов" : stage.clockGate === "start" ? "Запуск часов"
          : unlocked ? showIntro ? "Вступление" : showPoint ? "Локация" : "Поиск кодов" : "Загадка"}</span></div>
      <StageSegments completed={complete ? position : position - 1} current={position} total={total} label="Маршрут тестового прогона" />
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
    {unlocked && !complete && stage.completion && <CompletionPreview rule={stage.completion} found={progress}
      total={required.length} closeStage={() => setClosed(true)} />}
    {complete ? <>
      <p className="builder-success" role="status"><Check aria-hidden="true" />Этап пройден</p>
      {onNext && <button className="builder-primary" type="button" onClick={onNext}>
        {position < total ? "Следующий этап" : "Завершить прогон"}<ArrowRight />
      </button>}
    </>
      : <form onSubmit={event => {
        event.preventDefault();
        if (!unlocked) {
          if (!validRiddleAnswer(input) || !answers.some(answer => answer.trim() && riddleMatches(answer, input)))
            setFeedback(stage.clockGate ? "Код не подходит." : "Ответ не подходит.");
          else if (stage.clockGate) { setClosed(true); setInput(""); onNext?.(); }
          else { setPointOpened(true); setInput(""); setFeedback("Точка открыта."); }
          return;
        }
        const code = cleanBuilderCode(input);
        if (code.length !== 5 || !stage.codes.some(candidate => cleanBuilderCode(candidate.value) === code)) setFeedback("Код не подходит.");
        else if (found.includes(code)) setFeedback("Этот код уже засчитан.");
        else { setFound([...found, code]); setInput(""); setFeedback("Код принят."); }
      }}>
        <label className="builder-field">{stage.clockGate ? "Код заглушки" : unlocked ? "Код" : "Ответ"}
          <input value={input} placeholder={unlocked || stage.clockGate ? "Введите код" : "Введите ответ"} onChange={event => setInput(event.target.value)} />
        </label>
        <button type="submit" className="builder-primary">{stage.clockGate === "pause" ? "Поставить часы на паузу"
          : stage.clockGate === "start" ? "Запустить часы" : unlocked ? "Проверить код" : "Проверить ответ"}</button>
        <p className="builder-muted builder-preview-feedback" role="status">{feedback}</p>
      </form>}
    {(stage.hint?.trim() || stage.media?.hint) && <PreviewHint draft={draft} label="Подсказка" text={stage.hint}
      delay={stage.hintDelaySeconds ?? 0} media={stage.media?.hint} />}
    {stage.hints?.map((hint, index) => ({ hint, index }))
      .filter(({ hint }) => hint.phase === (unlocked ? "search" : "riddle") && (hint.text.trim() || hint.media))
      .sort((a, b) => a.hint.delaySeconds - b.hint.delaySeconds).map(({ hint, index }) => <PreviewHint key={hint.id}
        draft={draft} label={`Подсказка ${index + 1}`} text={hint.text} delay={hint.delaySeconds} media={hint.media} />)}
    </div>
  </section>;
}

export function DraftRun({ draft, payload, startAt, uploads, review = false }: {
  draft: string; payload: BuilderPayload; startAt: number; uploads: string[]; review?: boolean;
}) {
  const [position, setPosition] = useState(Math.max(0, startAt));
  const [run, setRun] = useState(0);
  const [finished, setFinished] = useState(false);
  const [crewTime, setCrewTime] = useState(() => ({ elapsed: 0, runningSince: Date.now() }));
  const [crewSeconds, setCrewSeconds] = useState(0);
  const stage = payload.stages[position];
  const total = payload.stages.length;
  const content = useRef<HTMLDivElement>(null);
  const failed = stage && uploads.some(key => key.startsWith(`${stage.id}/`) || position === 0 && key === `${draft}/intro`);

  const lastGate = payload.stages.slice(0, position).findLast(item => item.clockGate)?.clockGate;
  const waiting = position === 0 && stage?.clockGate === "start";
  const held = lastGate === "pause";
  const clockRunning = !waiting && !held && !finished;
  const hasCrewClock = payload.stages.some(item => item.clockGate);
  useEffect(() => {
    if (!hasCrewClock) return;
    const tick = () => setCrewSeconds(Math.floor((crewTime.elapsed + (clockRunning ? Date.now() - crewTime.runningSince : 0)) / 1000));
    const timer = window.setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [hasCrewClock, clockRunning, crewTime]);

  function move(next: number, reset = false, jump = false) {
    if (reset) setRun(value => value + 1);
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
        {finished ? <section className="builder-run-finish">
          <Check aria-hidden="true" />
          <h3>Прогон завершён</h3>
          <p>Можно вернуться к маршруту или пройти игру ещё раз.</p>
          <ShumGuide scene="finish" tip={review ? "Маршрут пройден. Можно вернуться к обзору проверенной версии." : "Маршрут пройден. Теперь можно показать его коменданту."} />
          <button type="button" className="builder-primary" onClick={() => move(0, true)}>Повторить прогон</button>
        </section> : <>
          <PreviewClock key={run} duration={Math.max(0, payload.durationMinutes * 60)} />
          {hasCrewClock && <CrewClock seconds={waiting ? 0 : crewSeconds} state={waiting ? "waiting" : held ? "held" : "running"} />}
          {failed ? <p className="builder-warning"><AlertTriangle size={18} />Вложение ещё не готово. Проверь загрузку в редакторе.</p>
            : stage && <DraftPreview key={`${run}/${stage.id}`} draft={draft} stage={stage}
              intro={payload.intro} introMedia={payload.introMedia} position={position + 1} total={total}
              onNext={() => move(position + 1)} />}
        </>}
      </div>
    </>}
  </section>;
}
