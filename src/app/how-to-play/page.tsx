import Link from "next/link";
import { ArrowLeft, ArrowRight, Flag, MapPin, Puzzle, ShieldCheck, UsersRound } from "lucide-react";
import { requirePlayer } from "@/lib/supabase/profile-session";
import styles from "./guide.module.css";

export const metadata = { title: "Как играть" };
export const dynamic = "force-dynamic";

const steps = [
  { title: "Соберите экипаж", Icon: UsersRound, detail: "Капитан подаёт заявку на игру из афиши и подтверждает стартовый состав. Гость входит в состав после того, как примет приглашение." },
  { title: "Откройте игровую комнату", Icon: Puzzle, detail: "После старта в комнате появляется задание. На некоторых этапах сначала нужно разгадать загадку, чтобы увидеть точку на карте." },
  { title: "Найдите коды", Icon: MapPin, detail: "Введите коды с локации в игровой комнате. Следующий этап откроется после зачёта обязательных кодов. Если организатор добавил подсказку, она откроется по таймеру." },
  { title: "Посмотрите итоги", Icon: Flag, detail: "После финиша организатор утверждает результаты. Очки за зачётную игру попадут в рейтинг сезона." },
];

export default async function HowToPlay() {
  await requirePlayer("/how-to-play");
  return <main className={`frame inner ${styles.guide}`} id="main">
    <Link href="/games" className="back-link"><ArrowLeft aria-hidden="true" />К афише</Link>
    <header className="section-heading"><h1>Как играть</h1></header>
    <ol className={styles.steps}>
      {steps.map(({ title, Icon, detail }) => <li key={title}>
        <Icon aria-hidden="true" />
        <div><h2>{title}</h2><p>{detail}</p></div>
      </li>)}
    </ol>
    <section className={styles.safety}>
      <ShieldCheck aria-hidden="true" />
      <div><h2>Безопасность на маршруте</h2><p>Соблюдайте ПДД и правила выбранной игры. Водитель пользуется приложением после остановки. Ищите коды только на разрешённых участках.</p></div>
    </section>
    <Link className="button primary" href="/demo">Попробовать демо<ArrowRight aria-hidden="true" /></Link>
  </main>;
}
