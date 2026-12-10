import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, LayoutGrid, MapPin, Route, Settings, UserRound } from "lucide-react";
import { WorkspaceLink } from "./workspace-transition";

export function OperationsNavigation({ active, title, back, subtitle, cities }: {
  active: "dispatcher" | "cities"; title: string; back: string; subtitle: string; cities?: boolean;
}) {
  return <>
    <nav className="work-rail" aria-label="Игры организатора">
      <Link href="/operations" className="work-brand" aria-label="MADZONE">
        <Image src="/brand/monogram.webp" alt="" width={40} height={30} />
      </Link>
      <WorkspaceLink href="/operations/builder"><LayoutGrid />Конструктор</WorkspaceLink>
      <WorkspaceLink href="/operations" aria-current={active === "dispatcher" ? "true" : undefined}><Route />Диспетчерская</WorkspaceLink>
      {(cities || active === "cities") && <WorkspaceLink href="/operations/admin" aria-current={active === "cities" ? "true" : undefined}><MapPin />Города</WorkspaceLink>}
      <WorkspaceLink href="/games" resume><UserRound />На платформу</WorkspaceLink>
      <WorkspaceLink href="/account/settings" className="work-settings"><Settings />Настройки</WorkspaceLink>
    </nav>
    <header className="work-top">
      <span className="work-desktop">MADZONE <span aria-hidden="true">/</span> <WorkspaceLink href={back}>{subtitle}</WorkspaceLink> <span aria-hidden="true">/</span> {title}</span>
      <WorkspaceLink href={back} className="work-back" aria-label={`Назад · ${subtitle}`}><ArrowLeft size={17} /></WorkspaceLink>
      <span className="work-mobile"><strong>{title}</strong><small>{subtitle}</small></span>
      <WorkspaceLink className="work-top-settings" href="/account/settings" aria-label="Настройки"><Settings size={19} /></WorkspaceLink>
    </header>
  </>;
}
