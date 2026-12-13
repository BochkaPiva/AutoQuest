import { BackLink } from "@/components/back-link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { isGameId } from "@/lib/game-registration";
import { type LiveRoom } from "@/lib/live-game-room";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { gameNoticeDeliveryReady } from "@/lib/game-notice-delivery";
import { gamePushDeviceCookie, gamePushPublicKey } from "@/lib/game-web-push";
import { LiveGameRoom } from "./live-game";

export const dynamic = "force-dynamic";
export const metadata = { title: "Игровая комната" };

export default async function GameRoomPage({ params }: { params: Promise<{ game: string }> }) {
  const { game } = await params;
  if (!isGameId(game)) notFound();

  const { supabase, userId } = await requirePlayer(`/games/${game}/room`);

  const device = (await cookies()).get(gamePushDeviceCookie)?.value;
  const [{ data, error }, push] = await Promise.all([
    supabase.rpc("game_room", { game }),
    device && isGameId(device) ? supabase.rpc("game_push_enabled", { game, device }) : null,
  ]);
  return (
    <main className="frame play-frame" id="main">
      {data && !error ? <LiveGameRoom key={`${game}:${userId}`} game={game} player={userId} initial={data as LiveRoom}
        telegramDeliveryReady={gameNoticeDeliveryReady()} pushPublicKey={gamePushPublicKey()} pushEnabled={push?.data === true} /> : (
        <section className="game-screen">
          <BackLink href={`/games/${game}/roster`} parents={[`/games/${game}`, "/account", "/team", "/games"]} />
          <div className="game-panel">
            <h1>Игровая комната</h1>
            <p className="form-note" role="status">{error ? "Комната пока недоступна. Попробуйте открыть её ещё раз."
              : "Комната открывается участникам утверждённого состава, когда подготовлен маршрут."}</p>
          </div>
        </section>
      )}
    </main>
  );
}
