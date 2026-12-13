import { ArrowRight, MapPinOff } from "lucide-react";
import Link from "next/link";

export default function NotFound() {
  return (
    <main id="main" className="frame missing-page">
      <MapPinOff aria-hidden="true" />
      <h1>Страница не найдена</h1>
      <p>Проверь адрес или выбери игру в афише.</p>
      <Link className="button primary" href="/games">К играм <ArrowRight aria-hidden="true" /></Link>
      <Link className="missing-home" href="/">Вернуться на главную</Link>
    </main>
  );
}
