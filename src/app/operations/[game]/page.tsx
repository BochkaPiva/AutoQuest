import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { ThemeControl } from "@/components/theme-control";
import { isGameId } from "@/lib/game-registration";
import { gameNoticeDeliveryReady } from "@/lib/game-notice-delivery";
import { type GameOperationWorkspace, type TelegramDeliveryStatus } from "@/lib/game-operations";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { OperationsNavigation } from "@/components/operations-navigation";
import type { CityAdministration } from "@/lib/city-administration";
import { OperationConsole } from "./operation-console";

export const metadata = { title: "Пульт игры" };
export const dynamic = "force-dynamic";

export default async function GameOperationsPage({ params }: { params: Promise<{ game: string }> }) {
  const { game } = await params;
  if (!isGameId(game)) notFound();

  const { supabase } = await requirePlayer(`/operations/${game}`);

  const canSendTelegram = gameNoticeDeliveryReady();
  const [{ data, error }, delivery, administration] = await Promise.all([
    supabase.rpc("game_operation_workspace", { game }),
    canSendTelegram ? supabase.rpc("game_telegram_delivery", { game }) : null,
    supabase.rpc("city_admin_workspace"),
  ]);
  const workspace = data as GameOperationWorkspace | null;
  const access = administration.data as CityAdministration | null;
  return (
    <main className={workspace && !error ? "ops-frame work-shell" : "frame ops-frame"} id="main">
      {workspace && !error ? <OperationsNavigation active="dispatcher" title="Пульт организатора"
        back="/operations" subtitle="Игры организатора" cities={Boolean(access?.hasAdminRole)} /> : <header className="roster-top">
        <Link href="/operations" className="back-link"><Icon name="back" />Игры организатора</Link>
        {workspace && <Link href={`/operations/${game}/results`} className="back-link"><Icon name="rating" />Итоги</Link>}
        <span className="mobile-theme"><ThemeControl /></span>
      </header>}
      {(!workspace || error) && <h1>Пульт организатора</h1>}
      {error ? <p className="empty-state" role="alert">Не удалось загрузить пульт игры.</p>
        : workspace ? <OperationConsole key={game} game={game} workspace={workspace} canSendTelegram={canSendTelegram}
          telegramDelivery={(delivery?.data as TelegramDeliveryStatus[] | null) ?? []} />
          : <p className="empty-state">Для этой игры нужен допуск организатора.</p>}
    </main>
  );
}
