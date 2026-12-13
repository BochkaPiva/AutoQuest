import Link from "next/link";
import { BackLink } from "@/components/back-link";
import { AlertTriangle, LockKeyhole } from "lucide-react";
import type { ReactNode } from "react";
import { Brand } from "@/components/brand";
import { WorkspaceExit } from "@/components/workspace-exit";
import { WorkspaceLink } from "@/components/workspace-transition";

export function DispatchShell({ builder, children }: { builder?: boolean; children: ReactNode }) {
  return <main className="dispatch-shell" id="main">
    <header className="dispatch-top">
      <Link href="/operations" aria-label="MADZONE · Диспетчерская"><Brand linked={false} /></Link>
      <span className="dispatch-word">Диспетчерская</span>
      <nav aria-label="Рабочее пространство">
        <Link href="/operations" aria-current="true">Запуски</Link>
        {builder && <WorkspaceLink href="/operations/builder">Конструктор</WorkspaceLink>}
      </nav>
      <WorkspaceExit />
    </header>
    <div className="dispatch-body">{children}</div>
  </main>;
}

export function DispatchBack({ href = "/operations", label = "Запуски", title }: { href?: string; label?: string; title?: string }) {
  return <BackLink href={href} scroll={!href.startsWith("?")} className="dispatch-back" label={label} title={title} />;
}

export function DispatchProblem({ denied = false, retry = "?", catalog = false, protocol = false }: {
  denied?: boolean; retry?: string; catalog?: boolean; protocol?: boolean;
}) {
  return <div className="dispatch-empty" role="alert">
    {denied ? <LockKeyhole /> : <AlertTriangle />}
    <h2>{denied ? "Доступ к пульту закрыт" : catalog ? "Не удалось загрузить список игр"
      : protocol ? "Не удалось загрузить протокол" : "Не удалось загрузить пульт игры"}</h2>
    <p>{denied ? "Назначение или сессия больше не действуют." : "Проверьте соединение и повторите запрос."}</p>
    {denied ? <Link className="button secondary dispatch-outline" href="/operations">К списку игр</Link>
      : <a className="button secondary dispatch-outline" href={retry}>Повторить</a>}
  </div>;
}
