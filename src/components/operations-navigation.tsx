import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, LayoutGrid, MapPin, Route, Settings, UserRound } from "lucide-react";

export function OperationsNavigation({ active, title, back, subtitle, cities }: {
  active: "dispatcher" | "cities"; title: string; back: string; subtitle: string; cities?: boolean;
}) {
  return <>
    <nav className="work-rail" aria-label="Игры организатора">
      <Link href="/operations" className="work-brand" aria-label="MADZONE">
        <Image src="/brand/monogram.webp" alt="" width={40} height={30} />
      </Link>
      <Link href="/operations/builder"><LayoutGrid />Игры</Link>
      <Link href="/operations" aria-current={active === "dispatcher" ? "true" : undefined}><Route />Пульт</Link>
      {(cities || active === "cities") && <Link href="/operations/admin" aria-current={active === "cities" ? "true" : undefined}><MapPin />Города</Link>}
      <Link href="/account"><UserRound />Профиль</Link>
      <Link href="/account/settings" className="work-settings"><Settings />Настройки</Link>
    </nav>
    <header className="work-top">
      <span className="work-desktop">MADZONE <span aria-hidden="true">/</span> <Link href={back}>{subtitle}</Link> <span aria-hidden="true">/</span> {title}</span>
      <Link href={back} className="work-back" aria-label={`Назад · ${subtitle}`}><ArrowLeft size={17} /></Link>
      <span className="work-mobile"><strong>{title}</strong><small>{subtitle}</small></span>
      <Link className="work-top-settings" href="/account/settings" aria-label="Настройки"><Settings size={19} /></Link>
    </header>
  </>;
}
