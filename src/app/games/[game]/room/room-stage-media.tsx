"use client";

import { useEffect, useState } from "react";
import { GameMediaPlayer } from "@/components/game-media-player";
import { visibleRoomMediaUrl, type GameMedia, type GameMediaSlot } from "@/lib/game-media";
import { useRoomUrl } from "./room-surface";

const labels = { task: "Задание", riddle: "Загадка", hint: "Подсказка", intro: "Вступление" };

export function RoomStageMedia({ game, position, slot, required = false }: {
  game: string; position: number; slot: GameMediaSlot; required?: boolean;
}) {
  const [asset, setAsset] = useState<GameMedia | null>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const endpoint = useRoomUrl(visibleRoomMediaUrl(game, position, slot));

  useEffect(() => {
    const fetchController = new AbortController();
    const signal = AbortSignal.any([fetchController.signal, AbortSignal.timeout(8000)]);
    fetch(endpoint, { signal, cache: "no-store" }).then(async response => {
      if (!response.ok) throw new Error("unavailable");
      const current = await response.json() as GameMedia | null;
      if (!fetchController.signal.aborted) setAsset(current);
    }).catch(() => {
      if (!fetchController.signal.aborted) setError(true);
    });
    return () => fetchController.abort();
  }, [endpoint, attempt]);

  if (error || (required && asset === null)) return <div className="game-media-status" role="status">
    <p>{required ? "Не удалось загрузить вложение." : "Не удалось проверить вложение."}</p>
    <button className="button secondary" type="button" onClick={() => {
      setError(false);
      setAsset(undefined);
      setAttempt(value => value + 1);
    }}>Повторить</button>
  </div>;
  if (required && asset === undefined) return <p className="game-media-status" role="status">Загружаем вложение…</p>;
  return asset ? <GameMediaPlayer key={asset.id} asset={asset} url={`${endpoint}&file=${asset.id}`} label={labels[slot]} /> : null;
}
