import Image from "next/image";
import { Check } from "lucide-react";
import { useRef, useState } from "react";
import { Icon } from "./icons";
import type { CrewClockState } from "@/lib/live-game-room";

function clockText(seconds: number) {
  return [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ].map((part) => String(part).padStart(2, "0")).join(":");
}

export function VerificationMark({ state }: { state: "pending" | "confirmed" }) {
  return <svg className="verification-mark" data-state={state} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9.5" pathLength="1" />
    {state === "confirmed" && <path d="m7.75 12.25 2.75 2.75 5.75-6" pathLength="1" />}
  </svg>;
}

export function GameTimer({ seconds, duration }: { seconds: number | null; duration?: number }) {
  return <section className="game-timer" aria-label="Таймер игры">
    <span>До конца игры</span>
    <div role="timer" aria-label={seconds === null ? "Синхронизация таймера" : undefined}>{seconds === null ? "–:–:–" : !duration ? clockText(seconds) :
      clockText(seconds).split("").map((digit, position) => digit === ":" ? ":" :
        <span className="time-place" key={position}><span key={digit}>{digit}</span></span>)}</div>
    {duration && seconds !== null && <svg className="game-dial" aria-hidden="true" viewBox="0 0 64 64" fill="none">
      <circle cx="32" cy="32" r="28" stroke="var(--line)" strokeWidth="4" />
      <circle cx="32" cy="32" r="28" stroke="currentColor" strokeWidth="4" pathLength="100"
        strokeDasharray="100" strokeDashoffset={100 * (1 - Math.min(1, Math.max(0, seconds / duration)))}
        transform="rotate(-90 32 32)" />
      <circle cx="32" cy="32" r="21" stroke="var(--subtle)" strokeWidth="3" pathLength="60" strokeDasharray=".6 4.4" />
      <path d="M32 18v14l9 5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>}
  </section>;
}

const crewClockLabels = {
  waiting: "Ожидает запуска", running: "Идёт", held: "На паузе у экипажа", paused: "Общая пауза", finished: "Остановлен",
};

export function CrewClock({ seconds, state }: { seconds: number; state: CrewClockState }) {
  return <section className="room-crew-clock" aria-label="Время экипажа">
    <div><strong>Время экипажа</strong><small>{crewClockLabels[state]}</small></div>
    <strong role="timer" aria-label="Часы экипажа">{clockText(seconds)}</strong>
  </section>;
}
export function GameProgress({ completed, current, total }: { completed: number; current: number; total: number }) {
  return <div className="game-progress">
    <p>Задание <strong>{String(current).padStart(2, "0")}</strong> / {String(total).padStart(2, "0")}</p>
    <StageSegments completed={completed} current={current} total={total} label="Завершённые задания" />
  </div>;
}

export function StageSegments({ completed, current, total, label, steps }: {
  steps?: boolean;
  completed: number;
  current?: number;
  total: number;
  label: string;
}) {
  if (total < 1) return null;
  if (steps && current) {
    // Limit numbered stops so even a 99-stage route fits on a narrow phone.
    const count = Math.min(total, 5);
    const start = Math.max(1, Math.min(current - 2, total - count + 1));
    return <div className="route-steps" role="progressbar" aria-label={label}
      aria-valuemin={0} aria-valuemax={total} aria-valuenow={completed}
      aria-valuetext={`Пройдено ${completed} из ${total}. Этап ${current}`}>
      {start > 1 && <span aria-hidden="true">…</span>}
      {Array.from({ length: count }, (_, index) => {
        const step = start + index;
        const done = step <= completed;
        return <span key={step} data-step={done ? "done" : step === current ? "current" : "pending"} aria-hidden="true">
          {done ? <Check /> : step}
        </span>;
      })}
      {start + count <= total && <span aria-hidden="true">…</span>}
    </div>;
  }
  const compact = total > 24;
  const currentCount = current === completed + 1 && completed < total ? 1 : 0;
  const sections = [
    { state: "done", count: completed },
    { state: "current", count: currentCount },
    { state: "pending", count: total - completed - currentCount },
  ];

  return <div className="progress-segments" data-compact={compact} role="progressbar" aria-label={label}
    aria-valuemin={0} aria-valuemax={total} aria-valuenow={completed}>
    {compact ? sections.filter(({ count }) => count > 0).map(({ state, count }) => (
      <span key={state} data-state={state} style={{ flexGrow: count }} />
    )) : Array.from({ length: total }, (_, step) => (
      <span key={step} data-state={step < completed ? "done" : step + 1 === current ? "current" : "pending"} />
    ))}
  </div>;
}

export function TaskCard({ title, children, photo, audio, coordinates }: {
  title: string;
  children: React.ReactNode;
  photo?: { src: string; alt: string; width: number; height: number };
  audio?: { src: string; caption: string };
  coordinates?: { label: string; url: string };
}) {
  return <section className="task-card" aria-labelledby="demo-title">
    <h1 id="demo-title" tabIndex={-1}>{title}</h1>
    <div className="task-copy">{children}</div>
    {photo && <Image src={photo.src} alt={photo.alt} width={photo.width} height={photo.height} className="task-photo" />}
    {audio && <figure className="task-audio">
      <figcaption>{audio.caption}</figcaption>
      <audio src={audio.src} controls preload="none" aria-label={audio.caption} />
    </figure>}
    {coordinates && <a className="task-link" href={coordinates.url}><Icon name="pin" />{coordinates.label}</a>}
  </section>;
}

export function CodeInput({ id, value, readOnly, invalid, feedbackId, numeric, codeLength, boxed, onChange }: {
  id: string;
  value: string;
  readOnly: boolean;
  invalid: boolean;
  feedbackId: string;
  numeric?: boolean;
  codeLength?: number;
  boxed?: boolean;
  onChange: (value: string) => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  const [pasteUnavailable, setPasteUnavailable] = useState(false);
  const [caret, setCaret] = useState(0);
  const slots = codeLength && codeLength <= 10 ? codeLength : 0;
  const exactFit = slots > 0 && Array.from(value).length <= 10;

  async function pasteCode() {
    try {
      const code = (await navigator.clipboard.readText()).trim();
      if (!field.current || field.current.readOnly) return;
      if (code) onChange(code);
      setPasteUnavailable(!code);
    } catch {
      setPasteUnavailable(true);
    }
    field.current?.focus();
  }

  return <>
    <div className="code-entry" data-boxed={boxed || undefined}>
      <div className="code-entry-field">
        <label className="visually-hidden" htmlFor={id}>Код</label>
        <input ref={field} id={id} name="code" className="field code-field"
          inputMode={numeric ? "numeric" : "text"}
          placeholder={numeric ? "3–7 цифр" : slots ? undefined : "Введите код"} data-spaced={exactFit}
          autoComplete="off" autoCapitalize={numeric ? "none" : "characters"} spellCheck={false} required
          aria-describedby={feedbackId} aria-invalid={invalid} readOnly={readOnly}
          value={value} onSelect={boxed ? (event) => setCaret(event.currentTarget.selectionStart ?? 0) : undefined}
          onChange={(event) => {
            setPasteUnavailable(false);
            onChange(event.target.value);
          }} />
        {slots > 0 && boxed ? <span className="code-boxes" aria-hidden="true">
          {Array.from({ length: slots }, (_, index) => <span key={index} data-filled={!!value[index] || undefined} data-caret={Math.min(caret, slots - 1) === index}>
            {value[index] || "–"}</span>)}
        </span> : slots > 0 && !value && <span className="code-slots" aria-hidden="true">
          {Array.from({ length: slots }, (_, index) => <i key={index} />)}
        </span>}
      </div>
      <button type="button" className="button secondary paste-code" aria-label="Вставить код"
        title="Вставить код" disabled={readOnly} onClick={pasteCode}><Icon name="paste" /></button>
    </div>
    {pasteUnavailable && <p className="form-note" role="status">Вставьте код через меню поля.</p>}
  </>;
}

export type MascotMood = "neutral" | "curious" | "happy" | "ironic" | "surprised" | "warning" | "asleep" | "victory";

const mascotImages: Record<MascotMood, string> = {
  neutral: "/images/shum.webp",
  curious: "/images/shum/curious.png",
  happy: "/images/shum/success.png",
  ironic: "/images/shum/focused.png",
  surprised: "/images/shum.webp",
  warning: "/images/shum.webp",
  asleep: "/images/shum/waiting.png",
  victory: "/images/shum/success.png",
};

export function MascotMessage({ children, mood = "neutral" }: { children: React.ReactNode; mood?: MascotMood }) {
  return <aside className="mascot-message" data-mood={mood}>
    <Image src={mascotImages[mood]} alt="" width={88} height={88} />
    <div className="mascot-bubble"><strong>ШУМ</strong><p>{children}</p></div>
  </aside>;
}
