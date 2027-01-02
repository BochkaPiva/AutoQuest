import { PosterHero } from "../poster";
import { BackLink } from "@/components/back-link";

export default function LoadingAnnouncement() {
  return <main className="announcement frame" id="main">
    <PosterHero pending>
      <div className="announcement-top">
        <BackLink className="announcement-back" href="/games" parents={["/team", "/account/notifications", "/operations/builder", "/operations/admin"]} />
      </div>
      <h1 className="visually-hidden">Анонс игры</h1>
    </PosterHero>
    <div className="announcement-content"><p className="form-note" role="status">Загружаем игру…</p></div>
  </main>;
}
