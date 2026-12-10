"use client";

import { useState } from "react";
import { GameMediaPlayer } from "@/components/game-media-player";
import { Icon } from "@/components/icons";
import type { LiveStageHint } from "@/lib/live-game-room";
import { useRoomUrl } from "./room-surface";

export function StageHint({ game, stage, hint, remaining, offline, open }: {
  game: string; stage: number; hint: LiveStageHint; remaining: number; offline: boolean; open: () => Promise<boolean>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const ready = hint.remaining === 0;
  const label = `Подсказка ${hint.position}`;
  const id = `hint-${hint.id}`;
  const mediaUrl = useRoomUrl(`/api/games/${game}/media?stage=${stage}&slot=hint&hint=${hint.id}&file=${hint.media?.id ?? ""}`);

  async function toggle() {
    if (expanded) { setExpanded(false); return; }
    setPending(true);
    const accepted = await open();
    setPending(false);
    setFailed(!accepted);
    setExpanded(accepted);
  }

  return <div className="room-sequence-hint">
    <button className="button secondary hint-button" type="button" aria-expanded={expanded} aria-controls={id}
      disabled={!ready || pending || offline} onClick={() => void toggle()}>
      <Icon name="light" />{label}
      {remaining > 0 && <span>{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}</span>}
    </button>
    <div id={id} hidden={!expanded || !ready}>
      {expanded && ready && hint.text && <p className="room-riddle-text">{hint.text}</p>}
      {expanded && ready && hint.media && <GameMediaPlayer asset={hint.media} label={label}
        url={mediaUrl} />}
    </div>
    {failed && <p className="form-note error" role="status">Не удалось открыть подсказку. Проверьте связь и этап.</p>}
  </div>;
}
