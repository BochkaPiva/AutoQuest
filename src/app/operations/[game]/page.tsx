import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { ThemeControl } from "@/components/theme-control";
import { isGameId } from "@/lib/game-registration";
import { type GameOperationWorkspace } from "@/lib/game-operations";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { OperationConsole } from "./operation-console";

export const metadata = { title: "Пульт игры" };
export const dynamic = "force-dynamic";

export default async function GameOperationsPage({ params }: { params: Promise<{ game: string }> }) {
  const { game } = await params;
  if (!isGameId(game)) notFound();

  const { supabase } = await requirePlayer(`/operations/${game}`);

  const { data, error } = await supabase.rpc("game_operation_workspace", { game });
  const workspace = data as GameOperationWorkspace | null;
  return (
    <main className="frame ops-frame" id="main">
      <header className="roster-top">
        <Link href="/operations" className="back-link"><Icon name="back" />Игры организатора</Link>
        {workspace && <Link href={`/operations/${game}/results`} className="back-link"><Icon name="rating" />Итоги</Link>}
        <span className="mobile-theme"><ThemeControl /></span>
      </header>
      <h1 className={workspace && !error ? "visually-hidden" : undefined}>Пульт организатора</h1>
      {error ? <p className="empty-state" role="alert">Не удалось загрузить пульт игры.</p>
        : workspace ? <OperationConsole game={game} workspace={workspace} />
          : <p className="empty-state">Для этой игры нужен допуск организатора.</p>}
    </main>
  );
}
