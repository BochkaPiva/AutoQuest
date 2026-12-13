import Image from "next/image";
import Link from "next/link";
import { BackLink } from "@/components/back-link";
import { LayoutGrid, MapPin, Route } from "lucide-react";
import { WorkspaceExit } from "./workspace-exit";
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
    </nav>
    <header className="work-top">
      <BackLink href={back} workspace />
      <span className="work-desktop">{subtitle} <span aria-hidden="true">/</span> {title}</span>
      <span className="work-mobile"><strong>{title}</strong><small>{subtitle}</small></span>
      <WorkspaceExit />
    </header>
  </>;
}
