"use client";

import { Check, Lightbulb, MapPin } from "lucide-react";
import { useEffect, useState } from "react";
import { GameMediaPlayer } from "@/components/game-media-player";
import { GameTimer, StageSegments } from "@/components/game-parts";
import { builderMapUrl, cleanBuilderCode, type BuilderMediaAsset, type BuilderStage, type StageCompletion } from "@/lib/game-builder";
import { draftMediaUrl } from "@/lib/game-media";
import { riddleMatches, validRiddleAnswer } from "@/lib/game-riddle";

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

export function DraftPreview({ draft, stage, intro, introMedia, duration, position, total }: {
  draft: string; stage?: BuilderStage; intro?: string; introMedia?: BuilderMediaAsset; duration: number; position: number; total: number;
}) {
  const [pointOpened, setPointOpened] = useState(false);
  const [found, setFound] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [feedback, setFeedback] = useState("");
  const [continueFromIntro, setContinueFromIntro] = useState(false);
  const [closed, setClosed] = useState(false);
  if (!stage) return <p className="builder-muted">Выбери этап для предпросмотра.</p>;
  const answers = stage.answers ?? [];
  const unlocked = pointOpened || (!stage.riddle?.trim() && !stage.media?.riddle && !answers.length);
  const showIntro = position === 1 && (intro?.trim() || introMedia) && !continueFromIntro && !pointOpened;
  const required = stage.codes.filter(code => !code.isBonus && code.value.length === 5);
  const progress = required.filter(code => found.includes(cleanBuilderCode(code.value))).length;
  const complete = stage.completion ? closed : required.length > 0 && progress === required.length;
  const primaryMedia = stage.media?.[unlocked ? "task" : "riddle"];
  const gis = builderMapUrl("gisUrl", stage.gisUrl);
  const yandex = builderMapUrl("yandexUrl", stage.yandexUrl);
  return <section className="builder-preview-stage" aria-label="Что видит игрок">
    <PreviewClock key={duration} duration={duration} />
    <div className="builder-preview-progress">
      <div className="builder-section-row"><span>Этап {String(position).padStart(2, "0")} / {String(total).padStart(2, "0")}</span>
        <span className="builder-badge">{unlocked ? "Поиск кодов" : "Загадка"}</span></div>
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
    {(!showIntro || !unlocked) && <>
    <h3>{stage.title || "Этап без названия"}</h3>
    {!unlocked ? (stage.riddle && <p>{stage.riddle}</p>) : <>
      {stage.pointLabel && <p className="builder-preview-point"><MapPin aria-hidden="true" />{stage.pointLabel}</p>}
      {(gis || yandex) && <div className="builder-preview-maps">
        {gis && <a className="builder-secondary" href={gis} target="_blank" rel="noopener noreferrer">2ГИС</a>}
        {yandex && <a className="builder-secondary" href={yandex} target="_blank" rel="noopener noreferrer">Яндекс Карты</a>}
      </div>}
      {(stage.task || !primaryMedia) && <p>{stage.task || "Задание ещё пустое."}</p>}
      <p className="builder-preview-count">{progress} / {required.length} обязательных</p>
    </>}
    {primaryMedia && <GameMediaPlayer key={primaryMedia.id} asset={primaryMedia}
      url={draftMediaUrl(draft, primaryMedia.id)} label={unlocked ? "Задание" : "Загадка"} />}
    {unlocked && !complete && stage.completion && <CompletionPreview rule={stage.completion} found={progress}
      total={required.length} closeStage={() => setClosed(true)} />}
    {complete ? <p className="builder-success"><Check aria-hidden="true" />Этап пройден</p>
      : <form onSubmit={event => {
        event.preventDefault();
        if (!unlocked) {
          if (!validRiddleAnswer(input) || !answers.some(answer => answer.trim() && riddleMatches(answer, input))) setFeedback("Ответ не подходит.");
          else { setPointOpened(true); setInput(""); setFeedback("Точка открыта."); }
          return;
        }
        const code = cleanBuilderCode(input);
        if (code.length !== 5 || !stage.codes.some(candidate => cleanBuilderCode(candidate.value) === code)) setFeedback("Код не подходит.");
        else if (found.includes(code)) setFeedback("Этот код уже засчитан.");
        else { setFound([...found, code]); setInput(""); setFeedback("Код принят."); }
      }}>
        <label className="builder-field">{unlocked ? "Код" : "Ответ"}
          <input value={input} placeholder={unlocked ? "Введите код" : "Введите ответ"} onChange={event => setInput(event.target.value)} />
        </label>
        <button type="submit" className="builder-primary">{unlocked ? "Проверить код" : "Проверить ответ"}</button>
        <p className="builder-muted builder-preview-feedback" role="status">{feedback}</p>
      </form>}
    {(stage.hint?.trim() || stage.media?.hint) && <PreviewHint draft={draft} label="Подсказка" text={stage.hint}
      delay={stage.hintDelaySeconds ?? 0} media={stage.media?.hint} />}
    {stage.hints?.map((hint, index) => ({ hint, index }))
      .filter(({ hint }) => hint.phase === (unlocked ? "search" : "riddle") && (hint.text.trim() || hint.media))
      .sort((a, b) => a.hint.delaySeconds - b.hint.delaySeconds).map(({ hint, index }) => <PreviewHint key={hint.id}
        draft={draft} label={`Подсказка ${index + 1}`} text={hint.text} delay={hint.delaySeconds} media={hint.media} />)}
    </>}
  </section>;
}
