"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { BackLink } from "@/components/back-link";
import { Icon } from "@/components/icons";
import { CodeInput, GameProgress, GameTimer, MascotMessage, TaskCard, VerificationMark } from "@/components/game-parts";
import { demoDuration, demoGameTitle, demoTasks } from "@/lib/demo-stages";
import { readDemoSession, storeDemoSession, useDemoSession } from "@/lib/demo-session";
import { normalizeGameCode } from "@/lib/game-code";

type Result = "idle" | "checking" | "format" | "incorrect" | "duplicate" | "offline" | "unavailable";

const replies: Record<Result, string> = {
  idle: "",
  checking: "Проверяем код…",
  format: "Введите от 3 до 7 цифр.",
  incorrect: "Код не подошёл. Попробуйте ещё раз.",
  duplicate: "Этот код уже зачтён на прошлом этапе.",
  offline: "Нет связи. Код сохранён. Повторите отправку, когда сеть появится.",
  unavailable: "Проверка сейчас недоступна. Код сохранён.",
};

export function DemoGame() {
  const session = useDemoSession();
  const [now, setNow] = useState<number | null>(null);
  const [result, setResult] = useState<Result>("idle");
  const inFlight = useRef(false);
  const clockOffset = useRef(0);
  const menuRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    function dismiss(event: Event) {
      if (menu?.open && !event.composedPath().includes(menu)) menu.open = false;
    }
    function onKey(event: KeyboardEvent) {
      if (menu?.open && event.key === "Escape") {
        menu.open = false;
        menu.querySelector("summary")?.focus();
      }
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const tick = () => setNow(Date.now() + clockOffset.current);

    async function sync() {
      const sentAt = Date.now();
      let deadline = sentAt + demoDuration;
      try {
        const response = await fetch("/api/demo", { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(3500)]) });
        if (!response.ok) throw new Error("Clock unavailable");
        const clock = await response.json() as { now: number; deadline: number };
        if (!Number.isFinite(clock.now) || !Number.isFinite(clock.deadline)) throw new Error("Clock invalid");
        clockOffset.current = clock.now - (sentAt + Date.now()) / 2;
        deadline = clock.deadline;
      } catch {
        // Demo can still open on a weak connection with a local clock.
      }
      if (!active) return;
      if (!readDemoSession()) storeDemoSession({ deadline, index: 0, solved: false, draft: "", hint: false, comments: true });
      tick();
    }

    void sync();
    const interval = window.setInterval(tick, 1000);
    window.addEventListener("online", sync);
    document.addEventListener("visibilitychange", tick);
    return () => {
      active = false;
      controller.abort();
      window.clearInterval(interval);
      window.removeEventListener("online", sync);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);

  const seconds = session && now !== null ? Math.max(0, Math.ceil((session.deadline - now) / 1000)) : null;
  const stage = session ? demoTasks[session.index] : null;
  const expired = seconds === 0;
  const checking = result === "checking";
  const solved = Boolean(session?.solved);
  const invalidCode = result === "incorrect" || result === "duplicate";
  const feedback = solved ? "Код зачтён." : expired ? "Время вышло. Можно начать демо заново." : replies[result];

  function move(restart = false) {
    if (!session) return;
    storeDemoSession({
      ...session, deadline: restart ? Date.now() + clockOffset.current + demoDuration : session.deadline,
      index: restart ? 0 : session.index + 1, solved: false, draft: "", hint: false,
    });
    setResult("idle");
    requestAnimationFrame(() => document.getElementById("demo-title")?.focus());
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || !session || session.solved || Date.now() + clockOffset.current >= session.deadline) return;
    const code = normalizeGameCode(session.draft);
    if (!code) { setResult("format"); return; }
    if (!navigator.onLine) { setResult("offline"); return; }

    inFlight.current = true;
    setResult("checking");
    try {
      const response = await fetch("/api/demo", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ index: session.index, code }),
        signal: AbortSignal.timeout(6500),
      });
      if (!response.ok) { setResult("unavailable"); return; }
      const { status } = await response.json();
      if (status === "correct") {
        const active = readDemoSession();
        if (active && active.index === session.index && active.deadline === session.deadline) {
          storeDemoSession({ ...active, solved: true });
          if (!matchMedia("(prefers-reduced-motion: reduce)").matches) navigator.vibrate?.(14);
          requestAnimationFrame(() => document.getElementById("demo-continue")?.focus());
        }
        setResult("idle");
      } else {
        setResult(status === "format" || status === "incorrect" || status === "duplicate" ? status : "unavailable");
      }
    } catch {
      setResult("offline");
    } finally {
      inFlight.current = false;
    }
  }

  return <section className="game-screen" aria-label="Демо-маршрут MADZONE">
    <header className="game-header">
      <BackLink href="/games" parents={["/games/demo", "/how-to-play"]} />
      <p>{demoGameTitle}</p>
      <details className="game-menu" ref={menuRef}>
        <summary className="icon-button" aria-label="Настройки демо"><Icon name="menu" /></summary>
        <div className="theme-options">
          <button type="button" aria-pressed={session?.comments ?? true} disabled={!session}
            onClick={() => session && storeDemoSession({ ...session, comments: !session.comments })}>
            <Icon name="check" /> Комментарии ШУМа
          </button>
          <button type="button" disabled={!session || checking} onClick={(event) => {
            const menu = event.currentTarget.closest("details");
            if (menu) menu.open = false;
            move(true);
          }}><Icon name="flag" /> Начать заново</button>
        </div>
      </details>
    </header>
    {!session ? <div className="game-card-skeleton" role="status">Загружаем задание…</div> : stage ? (
      <>
        <GameTimer seconds={seconds} duration={demoDuration / 1000} />
        <GameProgress completed={session.index + (solved ? 1 : 0)} current={session.index + 1} total={demoTasks.length} />
        <div className="game-panel demo-step" data-solved={solved || undefined} key={session.index}>
          <TaskCard title={stage.title}><p>{stage.task}</p></TaskCard>
          <form onSubmit={submit} className="code-form">
            <CodeInput id="demo-code" feedbackId="code-feedback" invalid={invalidCode || result === "format"} numeric
              readOnly={solved || checking || expired} value={session.draft}
              onChange={(draft) => { storeDemoSession({ ...session, draft }); setResult("idle"); }} />
            {solved ? (
              <button id="demo-continue" type="button" className="button primary" onClick={() => move()}>
                <VerificationMark state="confirmed" />
                {session.index + 1 === demoTasks.length ? "На финиш" : "Следующее задание"} <Icon name="arrow" />
              </button>
            ) : expired ? (
              <button type="button" className="button primary" onClick={() => move(true)}>Начать заново</button>
            ) : (
              <button type="submit" className="button primary" disabled={checking}>
                {checking && <VerificationMark state="pending" />}
                {checking ? "Проверяем…" : "Проверить код"}
              </button>
            )}
          </form>
          <p className={`form-note feedback ${solved ? "success" : feedback && !checking ? "error" : ""}`}
            id="code-feedback" aria-live="polite">{feedback}</p>
          <button className="button secondary hint-button" type="button" aria-expanded={session.hint}
            aria-controls="game-hint" aria-label={session.hint ? "Скрыть подсказку" : "Подсказка"}
            onClick={() => storeDemoSession({ ...session, hint: !session.hint })}>
            <Icon name="light" /> {session.hint ? "Скрыть подсказку" : "Подсказка"}
          </button>
        </div>
        <div id="game-hint" hidden={!session.hint}>
          {session.hint && <MascotMessage mood="curious">{stage.hint}</MascotMessage>}
        </div>
        {!session.hint && session.comments && (solved || invalidCode) &&
          <MascotMessage mood={solved ? "happy" : "ironic"}>
            {solved ? "Есть контакт. Можно двигаться дальше." : "Дайте загадке ещё один шанс."}
          </MascotMessage>
        }
      </>
    ) : (
      <div className="game-panel game-end demo-end">
        <VerificationMark state="confirmed" />
        <TaskCard title="Маршрут закрыт"><p>Коды зачтены · {demoTasks.length} из {demoTasks.length}</p></TaskCard>
        <div className="demo-actions">
          <Link className="button primary" href="/games">К играм</Link>
          <button type="button" className="button secondary" onClick={() => move(true)}>Пройти ещё раз</button>
        </div>
        {session.comments && <MascotMessage mood="victory">Два задания, два зачёта. Увидимся на маршруте.</MascotMessage>}
      </div>
    )}
  </section>;
}
