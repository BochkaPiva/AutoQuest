"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CalendarDays, ChevronRight, Search } from "lucide-react";
import { inviteGuestToGame } from "@/app/games/[game]/roster/actions";
import { findPlayerByHandle } from "@/app/player-lookup";
import { PlayerMark } from "@/components/player-mark";
import { normalizeHandle, playerHandle } from "@/lib/player-identity";
import team from "./team.module.css";
import styles from "./team-guest-invite.module.css";

type Game = { id: string; title: string; city: string; startsAt: string; timeZone: string };

function GameLabel({ game }: { game: Game }) {
  const date = new Intl.DateTimeFormat("ru", {
    day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: game.timeZone,
  }).format(new Date(game.startsAt));
  return <span><strong>{game.title}</strong><small>{game.city} · {date}</small></span>;
}

export function TeamGuestInvite({ games }: { games: Game[] }) {
  const [game, setGame] = useState<Game | null>(null);
  const [query, setQuery] = useState("");
  const [player, setPlayer] = useState<{ nickname: string; city: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const errorId = useId();
  const input = useRef<HTMLInputElement>(null);
  const previous = useRef<string | null>(null);
  const gameButton = useRef<HTMLButtonElement>(null);
  const done = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (sent) done.current?.focus();
    else if (game) input.current?.focus();
    else gameButton.current?.focus();
  }, [game, sent]);

  if (!game) return games.length ? <>
    <p className={styles.help}>Выбери игру. Гость присоединится только к её стартовому составу.</p>
    <ul className={styles.games} aria-label="Игры с открытой заявкой">
      {games.map(item => <li key={item.id}>
        <button type="button" className={styles.row} ref={node => {
          if (node && previous.current === item.id) gameButton.current = node;
        }} onClick={() => {
          previous.current = item.id;
          setGame(item);
        }}>
          <CalendarDays aria-hidden="true" /><GameLabel game={item} /><ChevronRight aria-hidden="true" />
        </button>
      </li>)}
    </ul>
  </> : <p className="form-note">Сейчас нет игр, для которых можно редактировать состав.</p>;

  const roster = <Link className="player-text-action" href={`/games/${game.id}/roster?tab=guests`}>
    Открыть состав<ArrowRight aria-hidden="true" />
  </Link>;

  if (sent && player) return <div className={team.inviteForm}>
    <div role="status" className={styles.confirmation}>
      <strong>Приглашение отправлено.</strong>
      <p>{playerHandle(player.nickname)} · «{game.title}»</p>
    </div>
    <p className={styles.help}>Дождись ответа гостя перед подтверждением состава.</p>
    {roster}
    <button ref={done} type="button" className="button primary"
      onClick={event => event.currentTarget.closest("dialog")?.close()}>Готово</button>
  </div>;

  return <form className={team.inviteForm} aria-busy={pending} onSubmit={async event => {
    event.preventDefault();
    if (pending) return;
    const nickname = normalizeHandle(query);
    if (!nickname) {
      setError("Введи от 3 до 24 символов. Подойдут латинские буквы, цифры и подчёркивание.");
      input.current?.focus();
      return;
    }
    setPending(true);
    setError("");
    try {
      if (player) {
        const reply = await inviteGuestToGame(game.id, player.nickname);
        if (reply.notice) setSent(true);
        else setError(reply.error || "Не удалось отправить приглашение.");
      } else {
        const reply = await findPlayerByHandle(nickname);
        if (reply.nickname) setPlayer({ nickname: reply.nickname, city: reply.city });
        else setError(reply.error || "Игрок не найден.");
      }
    } catch {
      setError("Связь прервалась. Проверь подключение и повтори попытку.");
    } finally {
      setPending(false);
    }
  }}>
    <div className={styles.nav}>
      <button type="button" className="mz-back" disabled={pending} onClick={() => {
        setGame(null);
        setPlayer(null);
        setError("");
      }}><ArrowLeft aria-hidden="true" />Назад</button>
      {!pending && roster}
    </div>
    <div className={styles.row}><CalendarDays aria-hidden="true" /><GameLabel game={game} /></div>
    <label className={team.searchField}>
      <Search aria-hidden="true" />
      <input ref={input} aria-label="@ник гостя" placeholder="@ник гостя" autoComplete="off" autoCapitalize="none"
        spellCheck={false} enterKeyHint="search" maxLength={25} value={query} readOnly={pending}
        aria-invalid={Boolean(error && !player)} aria-describedby={error ? errorId : undefined}
        onKeyDown={event => { if (player && event.key === "Enter") event.preventDefault(); }}
        onChange={event => { setQuery(event.target.value); setPlayer(null); setError(""); }} />
    </label>
    {player && <div role="status" className={styles.row}>
      <PlayerMark nickname={player.nickname} />
      <span><strong>{playerHandle(player.nickname)}</strong><small>{player.city}</small></span>
    </div>}
    <div className={team.inviteFooter}>
      {error && <p id={errorId} role="alert" className="form-note error">{error}</p>}
      <button type="submit" className="button primary" disabled={pending || !query.trim()}>
        {player ? pending ? "Отправляем…" : "Отправить приглашение" : pending ? "Ищем…" : "Найти игрока"}
      </button>
    </div>
  </form>;
}
