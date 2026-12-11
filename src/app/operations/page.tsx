import Link from "next/link";
import { notFound } from "next/navigation";
import { Brand } from "@/components/brand";
import { Icon } from "@/components/icons";
import { WorkspaceLink } from "@/components/workspace-transition";
import type { BuilderWorkspace } from "@/lib/game-builder";
import { canOpenDispatch, type OperatorGame } from "@/lib/game-operations";
import { requirePlayer } from "@/lib/supabase/profile-session";

export const metadata = { title: "Диспетчерская" };
export const dynamic = "force-dynamic";

export default async function OperationsPage() {
  const { supabase } = await requirePlayer("/operations");
  const [{ data, error }, builder] = await Promise.all([
    supabase.rpc("operator_games"),
    supabase.rpc("game_builder_workspace"),
  ]);
  const builderWorkspace = builder.data as BuilderWorkspace | null;
  const games = data as OperatorGame[] | null;
  const allowed = canOpenDispatch(games, builderWorkspace);
  if (!allowed && !error && !builder.error) notFound();

  return (
    <main className="frame ops-frame" id="main">
      <header className="workspace-library-top">
        <Brand linked={false} />
        <div className="workspace-library-tools">
          <WorkspaceLink href="/games" resume className="button primary workspace-exit"><Icon name="back" />На платформу</WorkspaceLink>
        </div>
      </header>
      <h1>Диспетчерская</h1>
      {Boolean(builderWorkspace?.cities.length) && <WorkspaceLink className="back-link" href="/operations/builder">
        <Icon name="game" />Конструктор игр<Icon name="arrow" />
      </WorkspaceLink>}
      {error || !allowed ? <p className="empty-state" role="alert">Не удалось загрузить список игр.</p>
        : !games?.length ? <p className="empty-state">Пульт появится здесь после публикации твоей игры или назначения диспетчером.</p> : (
          <ul className="ops-game-list">
            {games.map((game) => (
              <li key={game.id}>
                <Link href={`/operations/${game.id}`}>
                  <Icon name="game" />
                  <span><strong>{game.title}</strong><small>{game.city} · {new Intl.DateTimeFormat("ru-RU", {
                    timeZone: game.timeZone, dateStyle: "medium", timeStyle: "short",
                  }).format(new Date(game.startsAt))}</small></span>
                  <Icon name="arrow" />
                </Link>
              </li>
            ))}
          </ul>
        )}
    </main>
  );
}
