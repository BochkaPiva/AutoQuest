import Link from "next/link";
import { BackLink } from "@/components/back-link";
import {
  ArrowRight, ChevronRight, Flag, Focus, MapPin, Puzzle, ShieldCheck, UsersRound,
} from "lucide-react";
import styles from "./guide.module.css";

const chapters = [
  { slug: "start", title: "Подготовка и старт", detail: "Экипаж, заявка и первый вход в игровую комнату", Icon: UsersRound },
  { slug: "codes", title: "Локации и коды", detail: "Префикс, зоны поиска и обозначения A, B, G, E, N и ABG", Icon: Focus },
  { slug: "stages", title: "Типы заданий", detail: "Загадка, точка на карте и задания с агентом", Icon: Puzzle },
  { slug: "results", title: "Подсказки и зачёт", detail: "Как закрывается этап и считается результат", Icon: Flag },
  { slug: "safety", title: "Безопасность", detail: "Правила на дороге и на локации", Icon: ShieldCheck },
] as const;

const codeClasses = [
  ["A", "Баллонный", "Крупная надпись из 3–7 цифр, нанесённая краской из баллончика."],
  ["B", "Меченый маркерный", "Код написан маркером и относится к зоне с префиксом игры."],
  ["G", "С усилием", "Код обычно скрыт из прямого обзора. Чтобы его прочитать, требуется небольшое физическое усилие."],
  ["E", "Повышенный риск", "Обозначение повышенной опасности. При сомнении оставьте код и свяжитесь с организатором."],
  ["N", "Немеченый маркерный", "Может быть очень мелким или почти сливаться с поверхностью по цвету."],
  ["ABG", "Нестандартный или составной", "Способ получения ответа указан в задании. Например, ответ может собираться из отмеченных символов нескольких кодов."],
] as const;

type Chapter = (typeof chapters)[number];
const guidePath = "/how-to-play";
const chapterPath = (slug: string) => `${guidePath}/${slug}`;

export function findChapter(slug: string) {
  return chapters.find(chapter => chapter.slug === slug);
}

function CodeGuide() {
  return <>
    <section>
      <h2>Как читать разметку</h2>
      <p>Префикс помогает отличить метки текущей игры от оставшихся на локации с прошлых игр. Организатор сообщает актуальный префикс перед стартом или указывает его в задании.</p>
      <p>В задании может быть указана входная метка. Это символ или надпись, по которым экипаж узнаёт нужный вход на локацию.</p>
      <p>Обведённый префикс обозначает центр зоны поиска. У одной локации может быть несколько таких зон. Отсчитывайте радиус по прямой от метки в любую сторону, включая вверх и вниз. Точное расстояние смотрите в условиях игры.</p>
      <figure className={styles.marking}>
        <div><span className={styles.prefix}>ЧН</span><strong>Префикс игры</strong><small>Показывает, где искать</small></div>
        <div><code className={styles.codeSample}>00732</code><strong>Код с локации</strong><small>Вводите 3–7 цифр без префикса</small></div>
        <figcaption>Пример обозначений из задания и с локации</figcaption>
      </figure>
    </section>
    <section>
      <h2>Классы кодов</h2>
      <p>Так обозначают коды в формате «Авангард». Обозначения конкретного маршрута ищите в его условиях.</p>
      <table className={styles.codeTable}>
        <thead><tr><th scope="col">Класс</th><th scope="col">Что искать</th></tr></thead>
        <tbody>{codeClasses.map(([code, title, detail]) => <tr key={code}>
          <th scope="row"><code data-risk={code === "E" || undefined}>{code}</code></th>
          <td><strong>{title}</strong><p>{detail}</p></td>
        </tr>)}</tbody>
      </table>
    </section>
  </>;
}

function ChapterContent({ slug }: { slug: Chapter["slug"] }) {
  switch (slug) {
    case "start":
      return <>
        <section><h2>Выберите игру в афише</h2>
          <p>В карточке игры проверьте город, время старта и условия участия. Соберите экипаж и распределите роли. Водитель следит за дорогой, штурман ведёт маршрут, остальные помогают с загадками и поиском.</p>
        </section>
        <section><h2>Подтвердите состав</h2>
          <p>Капитан подаёт заявку и подтверждает стартовый состав. Гость войдёт в состав после того, как примет приглашение.</p>
        </section>
        <section><h2>Откройте игровую комнату</h2>
          <p>В момент старта в комнате появляется первое задание. Зарядите телефоны и заранее проверьте, что участники могут открыть комнату на своих устройствах.</p>
        </section>
      </>;
    case "codes":
      return <CodeGuide />;
    case "stages":
      return <>
        <section><h2>Короткая остановка</h2>
          <p>В задании сразу доступна точка. Доберитесь до неё, прочитайте условия поиска и введите найденные коды в игровой комнате.</p>
        </section>
        <section><h2>Локация с загадкой</h2>
          <p>Сначала решите загадку и отправьте ответ. После зачёта откроется точка на карте, где нужно искать коды.</p>
        </section>
        <section><h2>Агентский уровень и «лиса»</h2>
          <p>На агентском уровне часть задания выдаёт человек из команды организаторов. В задании «лиса» цель может перемещаться. Условия встречи и получения кода организатор описывает в задании.</p>
        </section>
      </>;
    case "results":
      return <>
        <section><h2>Как закрывается этап</h2>
          <p>Вводите коды по одному и проверяйте статус отправки. Следующий этап откроется после зачёта обязательных кодов. Если связь пропала, дождитесь подтверждения при восстановлении сети.</p>
        </section>
        <section><h2>Когда появится подсказка</h2>
          <p>Если для задания предусмотрена подсказка по таймеру, она станет доступна в игровой комнате, когда истечёт указанное время. Следите также за сообщениями диспетчера.</p>
        </section>
        <section><h2>Что означает «слив»</h2>
          <p>В условиях отдельных игр так могут называть предусмотренный организатором пропуск задания или кода. Возможность пропуска и его стоимость в минутах уточняйте в условиях конкретной игры.</p>
        </section>
        <section><h2>Где посмотреть результат</h2>
          <p>За принятый код, в том числе бонусный, получаешь 10 XP, за разгаданную загадку — 30 XP.
            Финиш приносит 50 XP каждому из стартового состава. В приквеле действуют те же правила.</p>
          <p>Если этап сняли, заработанный опыт остаётся. Очки за этот этап в рейтинг сезона не попадут.
            Места и очки сезона учитываются после утверждения итогов зачётной игры.</p>
        </section>
      </>;
    case "safety":
      return <>
        <section><h2>На дороге</h2>
          <p>Соблюдайте ПДД, выбирайте разрешённые места для остановки и парковки. Водитель пользуется игровым телефоном только после остановки.</p>
        </section>
        <section><h2>На локации</h2>
          <p>Ищите коды на разрешённых участках. Следуйте указаниям организатора и остановите поиск, если место выглядит опасным или доступ к нему закрыт.</p>
        </section>
        <section><h2>Если возникла проблема</h2>
          <p>Сообщите диспетчеру, если метка повреждена, точка недоступна или поиск стал небезопасным. В экстренной ситуации звоните 112.</p>
        </section>
      </>;
  }
}

export function Guide({ chapter }: { chapter?: Chapter }) {
  if (!chapter) return <main className={`frame inner ${styles.guide}`} id="main">
    <BackLink href="/games" />
    <header className={styles.hero}>
      <div>
        <h1>Как играть</h1>
        <p>От сбора экипажа до последнего кода. Откройте нужную главу перед выездом или попробуйте короткий маршрут в демо.</p>
        <Link className="button primary" href="/demo">Попробовать демо<ArrowRight aria-hidden="true" /></Link>
      </div>
    </header>
    <nav className={styles.contents} aria-label="Оглавление">
      {chapters.map(({ slug, title, detail, Icon }) => <Link key={slug} href={chapterPath(slug)}>
        <Icon aria-hidden="true" /><span><strong>{title}</strong><small>{detail}</small></span><ChevronRight aria-hidden="true" />
      </Link>)}
    </nav>
  </main>;

  const next = chapters[chapters.indexOf(chapter) + 1];
  return <main className={`frame inner ${styles.guide}`} id="main">
    <BackLink href={guidePath} />
    <div className={styles.chapterLayout}>
      <article className={styles.chapter}>
        <header><chapter.Icon aria-hidden="true" /><h1>{chapter.title}</h1></header>
        <ChapterContent slug={chapter.slug} />
        <footer className={styles.chapterFooter}>
          {next ? <Link href={chapterPath(next.slug)}><span><small>Следующая глава</small><strong>{next.title}</strong></span><ArrowRight aria-hidden="true" /></Link>
            : <Link href="/games"><span><small>Маршруты MADZONE</small><strong>К афише игр</strong></span><MapPin aria-hidden="true" /></Link>}
        </footer>
      </article>
      <nav className={styles.chapterNav} aria-label="Главы справочника">
        {chapters.map(({ slug, title }) => <Link key={slug} href={chapterPath(slug)} aria-current={slug === chapter.slug ? "page" : undefined}>{title}</Link>)}
      </nav>
    </div>
  </main>;
}
