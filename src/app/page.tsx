import { Suspense } from "react";
import { ArrowDown, ArrowRight, ArrowUpRight } from "lucide-react";
import { EntryDocuments } from "@/components/entry-documents";
import { authDestination, profileSetupUrl, signInUrl } from "@/lib/auth-destination";
import { playerIsReady } from "@/lib/player-identity";
import { playerSession } from "@/lib/supabase/profile-session";
import { telegramBotUrl } from "@/lib/telegram";
import { LandingQuestion } from "./landing-faq";
import { LandingHero, LandingStory } from "./landing-motion";
import { LandingRoute } from "./landing-route";
import { WelcomeWordmark } from "./welcome-wordmark";
import "./landing.css";

const faq = [
  ["Нужен ли опыт?", "Для первого выхода опыт не обязателен. Изучи правила выбранной игры и собери экипаж. Задания и подсказки будут в игровой комнате."],
  ["Что нужно для автоквеста?", "Автомобиль, экипаж и смартфон с доступом к игре. Требования конкретного события указаны в его правилах."],
  ["Можно ли играть без своей команды?", "Зарегистрироваться можно самостоятельно. Для участия в командной игре понадобится экипаж или приглашение, если оно предусмотрено правилами игры."],
  ["Как обеспечивается безопасность?", "Участники соблюдают ПДД и правила локаций. Водитель пользуется приложением только после остановки. Задания выполняются в разрешённых местах по правилам конкретной игры."],
] as const;

const photo = {
  wide: "/images/landing-hero-wide-960.webp 960w, /images/landing-hero-wide-1664.webp 1664w",
  portrait: "/images/landing-hero-portrait-600.webp 600w, /images/landing-hero-portrait-940.webp 940w",
  crew: "/images/landing-crew-900.webp 900w, /images/landing-crew-1600.webp 1600w",
  end: "/images/landing-finale-960.webp 960w, /images/landing-finale-1664.webp 1664w",
};

function LandingLogo() {
  return <a className="landing-logo" href="#main" aria-label="MADZONE, к началу страницы">
    <WelcomeWordmark variant="lockup" />
  </a>;
}

export default async function Home({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const [query, session] = await Promise.all([searchParams, playerSession()]);
  const next = authDestination(query.next);
  const target = session
    ? playerIsReady(session.profile) ? next : profileSetupUrl(next)
    : signInUrl(next);

  return (
    <main className="landing" id="main">
      <link rel="preload" as="image" href="/images/landing-hero-desktop.webp" media="(min-width: 900px)" fetchPriority="low" />
      <link rel="preload" as="image" href="/images/landing-hero-mobile.webp" media="(width < 900px)" fetchPriority="low" />
      <header className="landing-header">
        <div className="landing-frame">
          <LandingLogo />
          <nav aria-label="О проекте">
            <a href="#game">Как играть</a>
            <a href="#faq">Новичкам</a>
          </nav>
          <a className="landing-login" href={target}>{session ? "Продолжить" : "Войти"}<ArrowUpRight aria-hidden="true" /></a>
        </div>
      </header>
      <LandingHero desktop={photo.wide} mobile={photo.portrait}>
        <div className="landing-hero-brand">
          <p>Городские автоквесты</p>
          <h1 id="landing-title"><WelcomeWordmark /></h1>
        </div>
        <div className="landing-hero-content landing-frame">
          <p className="landing-hero-line">Город. Задания.<br /><strong>Твоя команда.</strong></p>
          <p className="landing-hero-description">Разгадывай загадки, находи локации и коды в реальном городе.</p>
          <a className="landing-button landing-challenge" href={target}>Принять вызов<ArrowRight aria-hidden="true" /></a>
          <a className="landing-scroll" href="#city"><span>Листай, чтобы узнать больше</span><ArrowDown aria-hidden="true" /></a>
        </div>
      </LandingHero>

      <LandingStory photo={photo.crew}>
        <div className="landing-frame landing-city-content">
          <p className="landing-index">01 / Другая сторона города</p>
          <h2 id="city-title">У города<br />две <strong>жизни.</strong></h2>
          <p className="landing-city-copy">Днём — знакомые улицы. Ночью — маршрут, который предстоит разгадать вместе с друзьями.</p>
        </div>
      </LandingStory>

      <section id="game" className="landing-route" aria-labelledby="landing-route-title">
        <div className="landing-frame">
          <p className="landing-index">02 / Маршрут</p>
          <h2 id="landing-route-title">Одна ночь.<br />Один маршрут.</h2>
          <LandingRoute />
        </div>
      </section>

      <section id="faq" className="landing-faq landing-frame" aria-labelledby="landing-faq-title">
        <div>
          <p className="landing-index">03 / Перед первой игрой</p>
          <h2 id="landing-faq-title">В первый<br />раз?</h2>
        </div>
        <div className="landing-faq-list">
          {faq.map(([question, answer], index) => <LandingQuestion key={question} index={index} question={question} answer={answer} />)}
        </div>
      </section>

      <section className="landing-finale" aria-labelledby="landing-finale-title">
        {/* eslint-disable-next-line @next/next/no-img-element -- Local prebuilt WebP, served directly. */}
        <img src="/images/landing-finale.webp" srcSet={photo.end} sizes="100vw"
          alt="" width={1664} height={832} loading="lazy" decoding="async" />
        <div className="landing-frame">
          <p className="landing-index">04 / Твой выход</p>
          <h2 id="landing-finale-title">Увидимся<br />после заката.</h2>
          <p className="landing-finale-copy">Присоединяйся к MADZONE. Выбирай игру и открывай город с другой стороны.</p>
          <a className="landing-button" href={target}>Присоединиться к MADZONE<ArrowUpRight aria-hidden="true" /></a>
        </div>
      </section>
      <footer className="landing-footer">
        <div className="landing-frame">
          <LandingLogo />
          <div className="landing-footer-links">
            <Suspense fallback={null}><EntryDocuments /></Suspense>
            <a href={telegramBotUrl}>ШУМ в Telegram <ArrowUpRight aria-hidden="true" /></a>
          </div>
        </div>
      </footer>
    </main>
  );
}
