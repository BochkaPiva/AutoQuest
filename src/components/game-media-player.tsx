"use client";

import { useRef, useState, type SyntheticEvent } from "react";
import type { GameMedia } from "@/lib/game-media";
import "./game-media-player.css";

export function GameMediaPlayer({ asset, url, label }: { asset: GameMedia; url: string; label: string }) {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  const position = useRef(0);
  const mediaType = asset.mime.split("/")[0];
  function rememberPosition(event: SyntheticEvent<HTMLMediaElement>) {
    position.current = event.currentTarget.currentTime;
  }
  const events = {
    onLoadedMetadata: (event: SyntheticEvent<HTMLMediaElement>) => {
      const media = event.currentTarget;
      if (position.current > 0 && media.duration > 0) media.currentTime = Math.min(position.current, media.duration);
      setState("ready");
    },
    onTimeUpdate: rememberPosition,
    onSeeking: rememberPosition,
    onError: () => setState("error"),
  };
  const src = attempt ? `${url}&retry=${attempt}` : url;
  if (asset.mime === "application/pdf") return <a className="button secondary" href={url}
    target="_blank" rel="noopener noreferrer" aria-label={`Открыть PDF · ${label}`}>Открыть PDF ↗</a>;
  return <div className="game-media-player" data-state={state}>
    {state === "loading" && <p className="game-media-status" role="status">Загружаем вложение…</p>}
    {state === "error" ? <div className="game-media-status" role="status">
      <p>Не удалось открыть вложение.</p>
      <button type="button" className="button secondary" onClick={() => {
        setAttempt(value => value + 1);
        setState("loading");
      }}>Повторить</button>
    </div> : mediaType === "image" ?
      <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`Увеличить изображение · ${label}`}>
        {/* Private images need the player's cookie when the browser requests them. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img key={attempt} src={src} alt={label} onLoad={() => setState("ready")} onError={events.onError} />
      </a> : mediaType === "audio" ?
        <audio key={attempt} src={src} aria-label={label} controls preload="metadata" {...events} />
        : <video key={attempt} src={src} aria-label={label} controls preload="metadata" playsInline {...events} />}
  </div>;
}
