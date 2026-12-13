import { notFound } from "next/navigation";
import { isGameId } from "@/lib/game-registration";
import { gameNoticeDeliveryReady } from "@/lib/game-notice-delivery";
import { type GameOperationWorkspace, type TelegramDeliveryStatus } from "@/lib/game-operations";
import { requirePlayer } from "@/lib/supabase/profile-session";
import type { BuilderWorkspace } from "@/lib/game-builder";
import { DispatchBack, DispatchProblem, DispatchShell } from "../dispatch-shell";
import { OperationConsole } from "./operation-console";

export const metadata = { title: "Пульт игры" };
export const dynamic = "force-dynamic";

export default async function GameOperationsPage({ params }: { params: Promise<{ game: string }> }) {
  const { game } = await params;
  if (!isGameId(game)) notFound();

  const { supabase } = await requirePlayer(`/operations/${game}`);

  const canSendTelegram = gameNoticeDeliveryReady();
  const [{ data, error }, delivery, builder] = await Promise.all([
    supabase.rpc("game_operation_workspace", { game }),
    canSendTelegram ? supabase.rpc("game_telegram_delivery", { game }) : null,
    supabase.rpc("game_builder_workspace"),
  ]);
  const workspace = data as GameOperationWorkspace | null;
  const canBuild = Boolean((builder.data as BuilderWorkspace | null)?.cities.some(city => !city.requiresMfa));
  return (
    <DispatchShell builder={canBuild}>
      {(!workspace || error) && <DispatchBack />}
      {error ? <DispatchProblem retry={`/operations/${game}`} />
        : workspace ? <OperationConsole key={game} game={game} workspace={workspace} canSendTelegram={canSendTelegram}
          telegramDelivery={(delivery?.data as TelegramDeliveryStatus[] | null) ?? []} deliveryFailed={Boolean(delivery?.error)} />
          : <DispatchProblem denied />}
    </DispatchShell>
  );
}
