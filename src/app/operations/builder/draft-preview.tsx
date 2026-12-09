"use client";

import { Check, Lightbulb, MapPin } from "lucide-react";
import { useEffect, useState } from "react";
import { GameMediaPlayer } from "@/components/game-media-player";
import { GameTimer, StageSegments } from "@/components/game-parts";
import { cleanBuilderCode, type BuilderStage } from "@/lib/game-builder";
import { draftMediaUrl } from "@/lib/game-media";

function riddleAnswer(value: string) {
  return value.trim().toLocaleLowerCase("ru").replace(/ё/g, "е").replace(/\s+/g, " ");
}

function PreviewClock({ duration }: { duration: number }) {
  const [remaining, setRemaining] = useState(duration);
  useEffect(() => {
    const deadline = Date.now() + duration * 1000;
    const interval = window.setInterval(() => setRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000))), 1000);
    return () => clearInterval(interval);
  }, [duration]);
  return <GameTimer seconds={remaining} />;
}

function PreviewHint({ stage, draft }: { stage: BuilderStage; draft: string }) {
  const [remaining, setRemaining] = useState(stage.hintDelaySeconds);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (stage.hintDelaySeconds <= 0) return;
    const deadline = Date.now() + stage.hintDelaySeconds * 1000;
    const interval = window.setInterval(() => {
      const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemaining(seconds);
      if (!seconds) clearInterval(interval);
    }, 1000);
    return () => clearInterval(interval);
  }, [stage.hintDelaySeconds]);
  return <div className="builder-preview-hint">
    <button className="builder-hint-control" type="button" disabled={remaining > 0} aria-expanded={open} onClick={() => setOpen(!open)}>
      <Lightbulb size={17} aria-hidden="true" />
      <span><strong>Подсказка</strong><small>{remaining > 0
        ? `Откроется через ${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`
        : open ? "Скрыть" : "Открыть"}</small></span>
    </button>
    {open && stage.hint && <p>{stage.hint}</p>}
    {open && stage.media?.hint && <GameMediaPlayer key={stage.media.hint.id} asset={stage.media.hint}
      url={draftMediaUrl(draft, stage.media.hint.id)} label="Подсказка" />}
  </div>;
}

export function DraftPreview({ draft, stage, duration, position, total }: {
  draft: string; stage?: BuilderStage; duration: number; position: number; total: number;
}) {
  const [pointOpened, setPointOpened] = useState(false);
  const [found, setFound] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [feedback, setFeedback] = useState("");
  if (!stage) return <p className="builder-muted">Выбери этап для предпросмотра.</p>;
  const unlocked = pointOpened || (!stage.riddle.trim() && !stage.media?.riddle && !stage.answers.length);
  const required = stage.codes.filter(code => !code.isBonus && code.value.length === 5);
  const progress = required.filter(code => found.includes(cleanBuilderCode(code.value))).length;
  const complete = required.length > 0 && progress === required.length;
  const primaryMedia = stage.media?.[unlocked ? "task" : "riddle"];
  return <section className="builder-preview-stage" aria-label="Что видит игрок">
    <PreviewClock key={duration} duration={duration} />
    <div className="builder-preview-progress">
      <div className="builder-section-row"><span>Этап {String(position).padStart(2, "0")} / {String(total).padStart(2, "0")}</span>
        <span className="builder-badge">{unlocked ? "Поиск кодов" : "Загадка"}</span></div>
      <StageSegments completed={complete ? position : position - 1} current={position} total={total} label="Маршрут тестового прогона" />
    </div>
    <h3>{stage.title || "Этап без названия"}</h3>
    {!unlocked ? (stage.riddle && <p>{stage.riddle}</p>) : <>
      {stage.pointLabel && <p className="builder-preview-point"><MapPin aria-hidden="true" />{stage.pointLabel}</p>}
      {(stage.task || !primaryMedia) && <p>{stage.task || "Задание ещё пустое."}</p>}
      <p className="builder-preview-count">{progress} / {required.length} обязательных</p>
    </>}
    {primaryMedia && <GameMediaPlayer key={primaryMedia.id} asset={primaryMedia}
      url={draftMediaUrl(draft, primaryMedia.id)} label={unlocked ? "Задание" : "Загадка"} />}
    {complete ? <p className="builder-success"><Check aria-hidden="true" />Этап пройден</p>
      : <form onSubmit={event => {
        event.preventDefault();
        if (!unlocked) {
          if (!stage.answers.some(answer => riddleAnswer(answer) && riddleAnswer(answer) === riddleAnswer(input))) setFeedback("Ответ не подходит.");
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
    {(stage.hint.trim() || stage.media?.hint) && <PreviewHint stage={stage} draft={draft} />}
  </section>;
}
