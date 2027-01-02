import Link from "next/link";
import { ChevronRight, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { WorkspaceLink } from "./workspace-transition";

export function PlayerRow({ href, icon: Icon, title, detail, action, className = "", workspace = false }: {
  href?: string; icon?: LucideIcon; title: string; detail?: string; action?: string; className?: string; workspace?: boolean;
}) {
  const contents = <>
    {Icon && <span className="player-row-icon"><Icon aria-hidden="true" /></span>}
    <span className="player-row-text"><strong>{title}</strong>{detail && <small>{detail}</small>}</span>
    {href && <span className="player-row-end">{action}<ChevronRight aria-hidden="true" /></span>}
  </>;
  const RowLink = workspace ? WorkspaceLink : Link;
  return href ? <RowLink className={`player-row ${className}`} href={href}>{contents}</RowLink>
    : <div className={`player-row ${className}`}>{contents}</div>;
}

export function PlayerSection({ title, action, children, className = "" }: {
  title: string; action?: ReactNode; children: ReactNode; className?: string;
}) {
  return <section className={`player-section ${className}`}>
    <div className="player-section-heading"><h2>{title}</h2>{action}</div>
    {children}
  </section>;
}
