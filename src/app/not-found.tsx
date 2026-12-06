import Link from "next/link";

export default function NotFound() {
  return (
    <main id="main" className="frame">
      <div className="work-card">
        <h1>Страница не найдена</h1>
        <Link className="button secondary" href="/">Вернуться на главную</Link>
      </div>
    </main>
  );
}
