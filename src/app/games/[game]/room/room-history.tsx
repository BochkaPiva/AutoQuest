"use client";

import { useEffect, useState } from "react";
import { GameMediaPlayer } from "@/components/game-media-player";
import { gameMediaEmptyText, type GameMedia } from "@/lib/game-media";
import type { StagePoint } from "@/lib/live-game-room";
import { useRoomUrl } from "./room-surface";

type HistoryMediaSlot = "intro" | "riddle" | "task";
type HistoryStage = {
  position: number; title: string; riddle: string | null; task: string | null; point: StagePoint | null;
  media: Partial<Record<HistoryMediaSlot, GameMedia>>;
};
type GameHistory = { intro: string | null; stages: HistoryStage[] };

function Attachment({ game, stage, slot, label }: { game: string; stage: HistoryStage; slot: HistoryMediaSlot; label: string }) {
  const asset = stage.media[slot];
  const url = useRoomUrl(`/api/games/${game}/media?stage=${stage.position}&slot=${slot}&file=${asset?.id ?? ""}&history=1`);
  return asset && <GameMediaPlayer key={asset.id} asset={asset} label={label}
    url={url} />;
}

function HistoryStageRow({ game, entry }: { game: string; entry: HistoryStage }) {
  const [open, setOpen] = useState(false);
  return <details onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{entry.position}. {entry.title}</summary>
    {open && <>
      {entry.riddle && entry.riddle !== gameMediaEmptyText && <p>{entry.riddle}</p>}
      {entry.task && entry.task !== gameMediaEmptyText && <p>{entry.task}</p>}
      <Attachment game={game} stage={entry} slot="riddle" label="Загадка" />
      <Attachment game={game} stage={entry} slot="task" label="Задание" />
      {entry.point && <div>
        <p>{entry.point.label}{entry.point.lat !== null && entry.point.lng !== null &&
          ` · ${entry.point.lat.toFixed(6)}, ${entry.point.lng.toFixed(6)}`}</p>
        <div className="room-point-links">
          {entry.point.maps?.gis && <a className="button secondary" href={entry.point.maps.gis} target="_blank" rel="noreferrer">2ГИС</a>}
          {entry.point.maps?.yandex && <a className="button secondary" href={entry.point.maps.yandex} target="_blank" rel="noreferrer">Яндекс Карты</a>}
        </div>
      </div>}
    </>}
  </details>;
}

export function RoomHistory({ game, player, stage, phase, locked }: { game: string; player: string; stage?: number; phase: string; locked: boolean }) {
  const [open, setOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [history, setHistory] = useState<GameHistory | null>(null);
  const [failed, setFailed] = useState(false);
  const endpoint = useRoomUrl(`/api/games/${game}/room?history=1`);

  useEffect(() => {
    if (!open) return;
    const request = new AbortController();
    fetch(endpoint, { cache: "no-store", headers: { "x-madzone-player": player },
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(6500)]) }).then(async response => {
      if (!response.ok) {
        if (!request.signal.aborted && (response.status === 401 || response.status === 403)) setHistory(null);
        throw new Error("unavailable");
      }
      const current = await response.json() as GameHistory;
      if (!request.signal.aborted) {
        setFailed(false);
        setHistory(current);
      }
    }).catch(() => { if (!request.signal.aborted) setFailed(true); });
    return () => request.abort();
  }, [open, endpoint, player, stage, phase, locked, attempt]);

  const opening = history?.stages.find(entry => entry.media.intro);
  return <details className="room-notification-settings room-played-history" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Открытые задания</summary>
    {open && <>
      {failed ? <><p className="form-note error" role="status">Не удалось загрузить историю.</p>
        <button type="button" className="button secondary" onClick={() => { setFailed(false); setAttempt(value => value + 1); }}>Повторить</button>
      </> : !history ? <p className="form-note" role="status">Загружаем историю…</p>
        : !history.intro && !history.stages.length && <p className="form-note">Открытые задания появятся здесь.</p>}
      {history && (history.intro || opening) && <section>
        <h3>Вступление</h3>{history.intro && <p>{history.intro}</p>}
        {opening && <Attachment game={game} stage={opening} slot="intro" label="Вступление" />}
      </section>}
      {history?.stages.map(entry => <HistoryStageRow key={entry.position} game={game} entry={entry} />)}
    </>}
  </details>;
}
