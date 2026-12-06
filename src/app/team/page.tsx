import type { Metadata } from "next";
import { DemoRunSummary } from "@/components/demo-run-summary";
import { Icon } from "@/components/icons";

export const metadata: Metadata = { title: "Команда" };

export default function TeamPage() {
  return <main className="frame inner club-frame" id="main">
    <header className="section-heading"><h1>Команда</h1></header>
    <section className="club-panel team-members" aria-labelledby="members-title">
      <span className="demo-run-icon"><Icon name="team" /></span>
      <div>
        <h2 id="members-title">Основной экипаж</h2>
        <p>Вы пока не в команде.</p>
      </div>
    </section>
    <DemoRunSummary />
  </main>;
}
