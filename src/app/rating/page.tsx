import type { Metadata } from "next";
import { DemoRunSummary } from "@/components/demo-run-summary";
import { requirePlayer } from "@/lib/supabase/profile-session";

export const metadata: Metadata = { title: "Рейтинг" };
export const dynamic = "force-dynamic";

function seasonLabel() {
  const date = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Omsk", month: "numeric", year: "numeric" });
  const parts = date.formatToParts(new Date());
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  if (month <= 2 || month === 12) {
    const start = month === 12 ? year : year - 1;
    return `Зима ${start}/${String(start + 1).slice(-2)}`;
  }
  return `${month <= 5 ? "Весна" : month <= 8 ? "Лето" : "Осень"} ${year}`;
}

export default async function RatingPage() {
  await requirePlayer("/rating");
  return <main className="frame inner club-frame" id="main">
    <header className="section-heading"><h1>Рейтинг</h1></header>
    <section className="club-panel rating-panel" aria-labelledby="rating-title">
      <header><h2 id="rating-title">Командный зачёт</h2><span>{seasonLabel()}</span></header>
      <table>
        <thead><tr><th scope="col">Место</th><th scope="col">Команда</th><th scope="col">Очки</th></tr></thead>
        <tbody><tr><td colSpan={3}>Рейтинг появится после первой зачётной игры.</td></tr></tbody>
      </table>
    </section>
    <DemoRunSummary hideBeforeStart />
  </main>;
}
