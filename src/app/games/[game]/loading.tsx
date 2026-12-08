import Link from "next/link";
import { Icon } from "@/components/icons";
import { ThemeControl } from "@/components/theme-control";

export default function LoadingAnnouncement() {
  return <main className="announcement frame" id="main">
    <header className="announcement-hero">
      <div className="announcement-top">
        <Link className="announcement-back icon-button" aria-label="К играм" href="/games"><Icon name="back" /></Link>
        <span className="mobile-theme"><ThemeControl /></span>
      </div>
      <div className="announcement-title"><h1>Анонс игры</h1></div>
    </header>
    <div className="announcement-content"><p className="form-note" role="status">Загружаем игру…</p></div>
  </main>;
}
