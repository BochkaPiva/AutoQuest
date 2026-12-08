import Link from "next/link";
import { Icon } from "@/components/icons";
import { ThemeControl } from "@/components/theme-control";
import type { BuilderWorkspace } from "@/lib/game-builder";
import { type OperatorGame } from "@/lib/game-operations";
import { requirePlayer } from "@/lib/supabase/profile-session";

export const metadata = { title: "Пульт организатора" };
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
      <header className="roster-top">
        <Link href="/account" className="back-link"><Icon name="back" />Профиль</Link>
        <span className="mobile-theme"><ThemeControl /></span>
      </header>
      <h1>Пульт организатора</h1>
      {Boolean(builderWorkspace?.cities.length) && <Link className="back-link" href="/operations/builder">
        <Icon name="game" />Конструктор игр<Icon name="arrow" />
      </Link>}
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
