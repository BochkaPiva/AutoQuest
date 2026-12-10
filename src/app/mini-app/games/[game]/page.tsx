import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { LiveGameRoom } from "@/app/games/[game]/room/live-game";
import { gameNoticeDeliveryReady } from "@/lib/game-notice-delivery";
import { isGameId } from "@/lib/game-registration";
import type { LiveRoom } from "@/lib/live-game-room";
import { miniRoomRpc, readMiniSession } from "@/lib/telegram-mini-server";

export const metadata = { title: "Игровая комната в Telegram" };

export default async function MiniRoomPage({ params }: { params: Promise<{ game: string }> }) {
  const { game } = await params;
  if (!isGameId(game)) notFound();
  const session = await readMiniSession();
  const room = session ? await miniRoomRpc(session, game, "enter") : null;
  if (session && room?.data && !room.error) {
    return <main className="mini-frame play-frame mini-room" id="main">
      <LiveGameRoom key={`${game}:${session.player}`} game={game} player={session.player} initial={room.data as LiveRoom}
        miniApp telegramDeliveryReady={gameNoticeDeliveryReady()} pushEnabled={false} pushPublicKey={null} />
    </main>;
  }
  const unavailable = room?.error && room.error.code !== "42501";
  return <main className="mini-frame mini-room-blocked" id="main">
    <Link href="/mini-app/games" className="mini-alt-link"><ArrowLeft aria-hidden="true" />К афише</Link>
    <section className="mini-idle">
      <div>
        <h1>{unavailable ? "Не удалось открыть комнату" : "Комната пока недоступна"}</h1>
        <p role="status">{unavailable ? "Проверь связь и открой игру из афиши ещё раз."
          : "Комната открывается после старта игры для участников утверждённого экипажа."}</p>
      </div>
    </section>
  </main>;
}
