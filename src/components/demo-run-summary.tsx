"use client";

import Link from "next/link";
import { Icon } from "./icons";
import { useDemoSession } from "@/lib/demo-session";
import { demoGameTitle, demoTasks } from "@/lib/demo-stages";

export function DemoRunSummary({ hideBeforeStart = false }: { hideBeforeStart?: boolean }) {
  const session = useDemoSession();
  if (hideBeforeStart && !session) return null;

  const completed = session ? session.index + Number(session.solved) : 0;
  const finished = session?.index === demoTasks.length;
  const action = finished ? "Открыть демо" : session ? "Продолжить демо" : "Начать демо";

  return <section className="club-panel demo-run" aria-labelledby="demo-run-title">
    <div className="demo-run-details">
      <span className="demo-run-icon"><Icon name="flag" /></span>
      <div>
        <h2 id="demo-run-title">{demoGameTitle}</h2>
        <p>Демо-маршрут</p>
      </div>
      <strong className="demo-run-score" aria-label={`Зачтено ${completed} из ${demoTasks.length}`}>
        {completed}<span> / {demoTasks.length}</span>
      </strong>
    </div>
    <Link href="/demo" className="button secondary">{action}<Icon name="arrow" /></Link>
  </section>;
}
