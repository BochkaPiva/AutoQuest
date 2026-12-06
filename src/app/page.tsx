import Link from "next/link";
import { Icon } from "@/components/icons";
import { telegramBotUrl } from "@/lib/telegram";

const steps = [
  { icon: "compass", title: "Разгадайте место", text: "На каждом этапе вас ждёт загадка, которая ведёт к следующей точке." },
  { icon: "pin", title: "Найдите коды", text: "Введите находки в общей комнате. Команда сразу увидит, что уже зачтено." },
  { icon: "flag", title: "Закройте маршрут", text: "После финиша смотрите результат команды и свой вклад." },
] as const;

export default function Home() {
  return (
    <main className="frame" id="main">
      <section className="hero" aria-labelledby="home-title">
        <div className="hero-copy">
          <p className="hero-category">Командные автоквесты</p>
          <h1 id="home-title">Город как<br />игровое поле.</h1>
          <p className="hero-description">Соберите экипаж, разгадайте локации и найдите коды на маршруте.</p>
          <div className="hero-actions">
            <Link href="/games" className="button primary">Смотреть игры <Icon name="arrow" /></Link>
            <Link href="/demo" className="button secondary">Демо</Link>
          </div>
        </div>
        <div className="hero-visual">
          <picture>
            <source media="(max-width: 720px)" srcSet="/images/night-route-mobile.webp" />
            {/* The two sources are already compressed for their target widths. */}
            <img src="/images/night-route.webp" width="1536" height="1024" alt="" fetchPriority="high" />
          </picture>
        </div>
      </section>
      <section id="game" className="how" aria-labelledby="how-title">
        <h2 id="how-title">Как проходит игра</h2>
        <ol className="steps">
          {steps.map((step) => (
            <li key={step.title}>
              <Icon name={step.icon} />
              <div><h3>{step.title}</h3><p>{step.text}</p></div>
            </li>
          ))}
        </ol>
      </section>
      <footer className="site-footer">
        <span>MADZONE</span>
        <a href={telegramBotUrl}>Бот в Telegram <Icon name="arrow" /></a>
      </footer>
    </main>
  );
}
