"use client";

import { SuccessToast } from "@/components/success-toast";
import { useEffect, useState } from "react";
import { Check, Search } from "lucide-react";
import { PlayerMark } from "@/components/player-mark";
import { invitePlayer } from "./actions";
import styles from "./team.module.css";

type Candidate = { nickname: string; pending: boolean };
type Result = { candidates: Candidate[] } | { error: string };
const connectionError = "Связь прервалась. Проверь подключение и повтори.";

export function TeamInviteSearch() {
  const [query, setQuery] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ needle: string; attempt: number; data: Result }>();
  const [selection, setSelection] = useState<string>();
  const [sent, setSent] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{ notice?: string; error?: string }>({});
  const [sending, setSending] = useState(false);
  const needle = query.trim().replace(/^@/, "").toLowerCase();
  const valid = /^[a-z0-9_]{2,24}$/.test(needle);
  const current = result?.needle === needle && result.attempt === attempt ? result.data : undefined;

  useEffect(() => {
    if (!valid) return;
    const request = new AbortController();
    const timer = window.setTimeout(async () => {
      let data: Result;
      try {
        const response = await fetch(`/api/team/invite-search?${new URLSearchParams({ q: needle })}`, {
          cache: "no-store", signal: request.signal,
        });
        if (response.status === 401) data = { error: "Сессия истекла. Войди снова, чтобы продолжить." };
        else if (response.status === 403) data = { error: "Приглашать игроков могут капитан и заместитель." };
        else if (!response.ok) data = { error: "Не удалось загрузить игроков. Повтори поиск." };
        else data = { candidates: await response.json() as Candidate[] };
      } catch {
        data = { error: connectionError };
      }
      if (!request.signal.aborted) setResult({ needle, attempt, data });
    }, 220);
    return () => {
      clearTimeout(timer);
      request.abort();
    };
  }, [needle, valid, attempt]);

  const matches = valid && current && "candidates" in current ? current.candidates : [];
  const selected = matches.find(player => player.nickname === selection && !player.pending && !sent.includes(player.nickname));
  const searchMessage = !valid
    ? needle && !/^[a-z0-9_]*$/.test(needle) ? "Введи ник латиницей. Можно использовать цифры и подчёркивание."
      : "Введи хотя бы два символа ника."
    : !current ? "Ищем игроков…"
    : "candidates" in current && !matches.length ? "Игроки не найдены. Проверь ник или введи другую часть." : "";

  return <form className={styles.inviteForm} aria-busy={sending} onSubmit={async event => {
    event.preventDefault();
    if (sending || !selected) return;
    const nickname = selected.nickname;
    setSending(true);
    setFeedback({});
    const form = new FormData();
    form.set("player-nickname", nickname);
    try {
      const state = await invitePlayer({}, form);
      setFeedback(state);
      if (state.notice) {
        setSent(previous => [...previous, nickname]);
        setSelection(undefined);
      }
    } catch {
      setFeedback({ error: connectionError });
    } finally {
      setSending(false);
    }
  }}>
    <label className={styles.searchField}>
      <Search aria-hidden="true" />
      <input type="search" aria-label="Поиск по нику" placeholder="Ник игрока" autoComplete="off" autoCapitalize="none"
        spellCheck={false} maxLength={25} value={query} readOnly={sending}
        onChange={event => {
          setQuery(event.target.value);
          setSelection(undefined);
          setFeedback({});
        }} />
    </label>
    <div className={styles.results} aria-busy={valid && !current}>
      {valid && current && "error" in current ? <div className={styles.searchStatus}>
        <p role="alert">{current.error}</p>
        <button type="button" className="button secondary" onClick={() => setAttempt(value => value + 1)}>Повторить поиск</button>
      </div> : searchMessage && <p className={styles.searchStatus} role="status">{searchMessage}</p>}
      {matches.length > 0 && <ul aria-label="Найденные игроки">
        {matches.map(player => {
          const pending = player.pending || sent.includes(player.nickname);
          return <li key={player.nickname}>
            <button type="button" aria-pressed={selection === player.nickname} disabled={pending || sending}
              onClick={() => { setSelection(player.nickname); setFeedback({}); }}>
              <PlayerMark nickname={player.nickname} />
              <strong>@{player.nickname}</strong>
              {pending ? <small>Приглашение отправлено</small>
                : selection === player.nickname ? <Check aria-hidden="true" /> : null}
            </button>
          </li>;
        })}
      </ul>}
    </div>
    <div className={styles.inviteFooter}>
      {feedback.error && <p className="form-note error" role="alert">{feedback.error}</p>}
      {feedback.notice && <SuccessToast message={feedback.notice} event={feedback} />}
      <button className="button primary" disabled={!selected || sending}>{sending ? "Отправляем…" : "Отправить приглашение"}</button>
    </div>
  </form>;
}
