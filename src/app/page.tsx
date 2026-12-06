import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowRight } from "lucide-react";
import { authDestination, profileSetupUrl, signInUrl } from "@/lib/auth-destination";
import { playerIsReady } from "@/lib/player-identity";
import { playerSession } from "@/lib/supabase/profile-session";
import { EntryDocuments } from "@/components/entry-documents";

export default async function Home({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const [query, session] = await Promise.all([searchParams, playerSession()]);
  const next = authDestination(query.next);
  const target = session
    ? playerIsReady(session.profile) ? next : profileSetupUrl(next)
    : signInUrl(next);

  return (
    <main className="entry-surface welcome" id="main">
      <section className="welcome-hero" aria-labelledby="welcome-title">
        <Image src="/images/welcome-night.webp" className="welcome-image" alt="" fill preload
          sizes="(max-width: 640px) 100vw, 600px" />
        <div className="welcome-brand">
          <h1 id="welcome-title" className="welcome-wordmark">
            <Image className="welcome-mark" src="/brand/monogram.webp" width={146} height={73} alt="" priority />
            <Image className="welcome-word" src="/brand/wordmark.webp" width={484} height={60}
              alt="MADZONE" priority />
          </h1>
          <p>Городская<br />игровая платформа</p>
        </div>
        <div className="welcome-actions">
          <Link className="entry-action entry-primary" href={target}>
            {session ? "Продолжить" : "Войти или зарегистрироваться"}<ArrowRight aria-hidden="true" />
          </Link>
          <a className="welcome-more" href="#game">Узнать о проекте<ArrowDown aria-hidden="true" /></a>
        </div>
      </section>
      <section id="game" className="welcome-about" aria-labelledby="about-title">
        <h2 id="about-title">Как проходит игра</h2>
        <p>Соберите экипаж, разгадайте локации и найдите коды на городском маршруте. В игровой комнате команда видит общий прогресс, а на финише — результат и вклад каждого.</p>
        <EntryDocuments />
      </section>
    </main>
  );
}
