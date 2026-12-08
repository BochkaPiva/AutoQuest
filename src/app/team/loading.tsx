import { ThemeControl } from "@/components/theme-control";

export default function LoadingTeam() {
  return <main className="crew-frame" id="main">
    <header className="crew-heading"><h1>Команда</h1><span className="mobile-theme"><ThemeControl /></span></header>
    <p className="empty-state" role="status">Загружаем команду…</p>
  </main>;
}
