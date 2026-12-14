"use client";

import { useRef, useState } from "react";
import { ChevronDown, ChevronRight, Coins, FolderOpen, KeyRound, Puzzle, Search, Star, Wrench } from "lucide-react";
import { draftMediaUrl } from "@/lib/game-media";
import type { StoryEntry } from "@/lib/live-game-room";
import { storyKindLabels, storySourceLabels } from "@/lib/story-builder";
import { PlayerDialog } from "./player-dialog";
import { GameMediaPlayer } from "./game-media-player";
import styles from "./story-inventory.module.css";

const icons = { clue: Search, key: KeyRound, fragment: Puzzle, tool: Wrench, token: Coins, souvenir: Star };
type Props = {
  entries: StoryEntry[]; draft?: string; game?: string; miniApp?: boolean; active: boolean; offline?: boolean;
  apply: (id: string) => Promise<string>;
};

function Finding({ entry, entries, draft, game, miniApp, active, offline, apply }: Props & { entry: StoryEntry }) {
  const Icon = icons[entry.kind];
  const [expanded, setExpanded] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const token = entry.kind === "token";
  async function useItem() {
    if (pending) return;
    if (token && !confirm) { setConfirm(true); return; }
    setPending(true);
    setError("");
    try {
      const result = await apply(entry.id);
      if (result === "closed") setError("Этап изменился. Открой досье ещё раз.");
      else if (result !== "ok" && result !== "used") throw new Error();
    } catch { setError("Нет подтверждения. Проверь связь и повтори. Повтор безопасен."); }
    finally { setPending(false); setConfirm(false); }
  }
  return <details className={styles.item} onToggle={event => {
    setExpanded(event.currentTarget.open);
    if (!event.currentTarget.open) setConfirm(false);
  }}>
    <summary>
      <Icon aria-hidden size={21} />
      <span><small>{storyKindLabels[entry.kind]} · Этап {entry.stage}</small><strong>{entry.title}</strong>
        {entry.used && <small>{token ? "Жетон потрачен" : "Применено"}</small>}</span>
      <ChevronDown aria-hidden size={18} />
    </summary>
    {expanded && <div className={styles.body}>
      <small>{storySourceLabels[entry.source]}{entry.finder && ` · ${entry.finder}`}</small>
      {entry.reaction && <p className={styles.reaction}><strong>ШУМ</strong> {entry.reaction}</p>}
      <p>{entry.text}</p>
      {!!entry.requires?.length && <p>В комплекте · {entry.requires.map(id => entries.find(it => it.id === id)?.title).filter(Boolean).join(", ")}</p>}
      {entry.media && <GameMediaPlayer label={entry.title} asset={entry.media}
        url={draft ? draftMediaUrl(draft, entry.media.id) : `/api/games/${game}/media?stage=${entry.stage}&slot=story&file=${entry.media.id}${miniApp ? "&mini=1" : ""}`} />}
      {entry.usable && active && <>
        {confirm && <p>Потратить жетон за весь экипаж? Результат останется у всех в досье.</p>}
        <div className={styles.actions}>
          {confirm && <button type="button" disabled={pending} onClick={() => setConfirm(false)}>Отмена</button>}
          <button type="button" disabled={offline || pending} onClick={useItem}>
            {pending ? "Проверяем…" : confirm ? "Подтвердить" : token ? "Потратить жетон" : "Применить"}
          </button>
        </div>
        {(offline || error) && <small role="status">{offline ? "Для применения нужна связь." : error}</small>}
      </>}
      {entry.reveal && <p className={styles.result} role="status">{entry.reveal}</p>}
    </div>}
  </details>;
}

export function StoryInventory(props: Props) {
  const { entries } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(entries.length);
  const latest = entries.at(-1);
  if (!latest) return null;
  const fresh = seen < entries.length;
  return <>
    <button className={styles.trigger} type="button" aria-haspopup="dialog" onClick={() => {
      setOpen(true); setSeen(entries.length); dialog.current?.showModal();
    }}>
      <FolderOpen aria-hidden size={23} />
      <span aria-live="polite">
        <strong>Досье экипажа · {entries.length}</strong>
        <small>{fresh ? latest.reaction ? `ШУМ · ${latest.reaction}` : `Получено · ${latest.title}` : latest.title}</small>
      </span>
      <ChevronRight size={18} aria-hidden />
    </button>
    <PlayerDialog title="Досье экипажа" dialog={dialog} onClose={() => { setOpen(false); setSeen(entries.length); }}>
      <div className={styles.list}>
        <small>Находки общие. Результат увидит весь экипаж.</small>
        {open && entries.toReversed().map(entry => <Finding key={entry.id} {...props} entry={entry} />)}
      </div>
    </PlayerDialog>
  </>;
}
