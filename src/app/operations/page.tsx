import Link from "next/link";
import { Brand } from "@/components/brand";
import { Icon } from "@/components/icons";
import { WorkspaceLink } from "@/components/workspace-transition";
import { ThemeControl } from "@/components/theme-control";
import type { BuilderWorkspace } from "@/lib/game-builder";
import { type OperatorGame } from "@/lib/game-operations";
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
  return (
    <main className="frame ops-frame" id="main">
      <header className="workspace-library-top">
        <Brand linked={false} />
        <div className="workspace-library-tools">
          <ThemeControl />
          <WorkspaceLink href="/games" resume className="button primary workspace-exit"><Icon name="back" />На платформу</WorkspaceLink>
        </div>
      </header>
      <h1>Диспетчерская</h1>
      {Boolean(builderWorkspace?.cities.length) && <WorkspaceLink className="back-link" href="/operations/builder">
        <Icon name="game" />Конструктор игр<Icon name="arrow" />
      </WorkspaceLink>}
      {error ? <p className="empty-state" role="alert">Не удалось загрузить список игр.</p>
        : !games?.length ? <p className="empty-state">У вас пока нет назначенных игр.</p> : (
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
