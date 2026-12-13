import { BackLink } from "@/components/back-link";

export default function LoadingAnnouncement() {
  return <main className="announcement frame" id="main">
    <header className="announcement-hero">
      <div className="announcement-top">
        <BackLink className="announcement-back" href="/games" parents={["/team", "/account/notifications", "/operations/builder", "/operations/admin"]} />
      </div>
      <div className="announcement-title"><h1>Анонс игры</h1></div>
    </header>
    <div className="announcement-content"><p className="form-note" role="status">Загружаем игру…</p></div>
  </main>;
}
