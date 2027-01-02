"use client";

import { SuccessToast } from "@/components/success-toast";
import { useDialogMotion } from "@/components/use-dialog-motion";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import { PlayerCard } from "@/components/player-card";
import type { PlayerPreviews } from "@/lib/player-card";
import { PlayerMark } from "@/components/player-mark";
import { guestLabels, type RosterWorkspace } from "@/lib/game-registration";
import { normalizeHandle, playerHandle } from "@/lib/player-identity";
import { findPlayerByHandle } from "@/app/player-lookup";
import { answerGuest, inviteGuestToGame, saveRoster, type RosterFeedback } from "./actions";

function Feedback({ state }: { state: RosterFeedback }) {
  if (state.error) return <p className="form-note error" role="alert">{state.error}</p>;
  if (state.notice) return <SuccessToast message={state.notice} event={state} />;
  return null;
}

async function submitRosterAction(
  action: (state: RosterFeedback, form: FormData) => Promise<RosterFeedback>,
  state: RosterFeedback,
  form: FormData,
) {
  try {
    return await action(state, form);
  } catch (error) {
    if (!navigator.onLine || error instanceof TypeError) {
      return { error: "Связь прервалась. Проверьте подключение и повторите действие." };
    }
    throw error;
  }
}

function Candidate({ nickname, role, previews }: { nickname: string | null; role?: string; previews: PlayerPreviews }) {
  return nickname ? <PlayerCard player={{ nickname, avatarVersion: null }} preview={previews[nickname]}
    role={role} href={null} /> : <span>{playerHandle(nickname)}</span>;
}

export function RosterForm({ previews, game, roster, min, max, deadline, deadlineLabel, initialView }: {
  previews: PlayerPreviews; game: string; roster: NonNullable<RosterWorkspace["captainRoster"]>; min: number; max: number;
  deadline: string; deadlineLabel: string;
  initialView: "members" | "guests";
}) {
  const [view, setView] = useState(initialView);
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [selected, setSelected] = useState(() => roster.members.filter((member) => member.selected).map((member) => member.id));
  const [guests, setGuests] = useState(() => roster.guests.map(({ id }) => id));
  const [guestInput, setGuestInput] = useState("");
  const [guestError, setGuestError] = useState("");
  const [adding, setAdding] = useState(false);
  const [foundGuest, setFoundGuest] = useState("");
  const [finding, setFinding] = useState(false);
  const guestDialog = useRef<HTMLDialogElement>(null);
  useDialogMotion(guestDialog, "(max-width: 850px)");
  const accepted = roster.guests.filter(guest => guest.status === "accepted" &&
    (guests.includes(guest.id) || guest.nickname !== null && guests.includes(guest.nickname)));
  const confirmedCount = selected.length + accepted.length;
  const unresolvedGuests = guests.length - accepted.length;
  const count = selected.length + guests.length;
  const [state, action, pending] = useActionState(
    (previous: RosterFeedback, form: FormData) => submitRosterAction(saveRoster.bind(null, game), previous, form), {},
  );

  useEffect(() => {
    if (adding && view === "guests" && guestDialog.current && !guestDialog.current.open) guestDialog.current.showModal();
  }, [adding, view]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setGuests((current) => current.map((token) =>
      roster.guests.find((guest) => guest.nickname === token)?.id ?? token)));
    return () => cancelAnimationFrame(frame);
  }, [roster.guests]);

  async function searchGuest() {
    const nickname = normalizeHandle(guestInput);
    if (!nickname) {
      setGuestError("Введите @ник гостя латиницей.");
    } else if (guests.includes(nickname)
      || roster.guests.some((guest) => guest.nickname === nickname && guests.includes(guest.id))) {
      setGuestError("Этот гость уже в списке.");
    } else if (count >= max) {
      setGuestError("В составе уже нет свободных мест.");
    } else if (roster.members.some(member => member.nickname === nickname)) {
      setGuestError("Игрок уже в основном экипаже.");
    } else {
      setFinding(true);
      setFoundGuest("");
      setGuestError("");
      try {
        const result = await findPlayerByHandle(nickname);
        if (result.nickname) setFoundGuest(result.nickname);
        else setGuestError(result.error || "Игрок не найден.");
      } catch {
        setGuestError("Проверьте связь и повторите поиск.");
      } finally { setFinding(false); }
    }
  }

  async function inviteGuest() {
    if (!foundGuest || finding || pending) return;
    setFinding(true);
    setGuestError("");
    try {
      const outcome = await inviteGuestToGame(game, foundGuest);
      if (outcome.error) { setGuestError(outcome.error); return; }
      setGuests(current => [...current, foundGuest]);
      setGuestInput("");
      setFoundGuest("");
      guestDialog.current?.close();
    } catch { setGuestError("Не удалось отправить приглашение. Повторите попытку."); }
    finally { setFinding(false); }
  }

  return (
    <form action={action} className="roster-form" aria-busy={pending} onReset={(event) => event.preventDefault()}>
      <div className="roster-picker">
        <div className="roster-tabs" role="group" aria-label="Состав">
          <button type="button" aria-pressed={view === "members"} aria-controls="roster-members" onClick={() => setView("members")}>Свои <span>· {roster.members.length}</span></button>
          <button type="button" aria-pressed={view === "guests"} aria-controls="roster-guests" onClick={() => setView("guests")}>Гости <span>· {guests.length}</span></button>
        </div>
        <fieldset id="roster-members" className="roster-members" hidden={view !== "members"} disabled={pending}>
          <legend className="visually-hidden">Игроки основного состава</legend>
          <h2>Основной экипаж</h2>
          {roster.members.length === 0 && <p className="roster-empty-list">В команде пока нет доступных участников.</p>}
          {roster.members.map(({ id, nickname, isCaptain }) => {
            const checked = selected.includes(id);
            return (
              <label key={id} className="roster-player">
                <Candidate nickname={nickname} role={isCaptain ? "Капитан" : undefined} previews={previews} />
                <input type="checkbox" name="members" value={id} checked={checked} disabled={!checked && count >= max}
                  onChange={() => setSelected(checked ? selected.filter((item) => item !== id) : [...selected, id])} />
              </label>
            );
          })}
        </fieldset>
        <button type="button" className="button secondary roster-add" disabled={pending || count >= max}
          onClick={() => { setView("guests"); setAdding(true); }}><Icon name="plus" />Пригласить гостя</button>
        <div id="roster-guests" className="roster-guests" hidden={view !== "guests"}>
          {!guests.length && !adding && <p className="roster-empty-list">{count >= max
            ? "Свободных мест нет. Сними отметку с одного игрока на вкладке «Свои»."
            : "Гостей пока нет. После приглашения дождись ответа игрока, чтобы подтвердить состав."}</p>}
          {guests.length > 0 && <ul>
            {guests.map((token) => {
              const existing = roster.guests.find((guest) => guest.id === token || guest.nickname === token);
              const nickname = existing ? existing.nickname : normalizeHandle(token);
              const label = playerHandle(nickname);
              return (
                <li key={token} className="roster-player">
                  <Candidate nickname={nickname} previews={previews}
                    role={existing ? guestLabels[existing.status] : "Приглашение отправлено"} />
                  <input type="hidden" name="guests" value={existing?.id ?? token} />
                  <button type="button" className="icon-button" disabled={pending} aria-label={`Убрать ${label}`}
                    onClick={() => setGuests(guests.filter((value) => value !== token))}><Icon name="close" /></button>
                </li>
              );
            })}
          </ul>}
          <dialog ref={guestDialog} className="roster-guest-dialog" aria-labelledby="guest-search-title" data-swipe-sheet="" aria-busy={finding}
            onClose={() => { setAdding(false); setGuestError(""); setFoundGuest(""); }}>
            <div className="sheet-grip" data-sheet-grip="" aria-hidden="true" />
            <h2 id="guest-search-title">Пригласить гостя</h2>
            <label className="form-label" htmlFor="guest-nickname">@ник гостя</label>
            <input id="guest-nickname" className="field" maxLength={25} value={guestInput} autoCapitalize="none" spellCheck={false} enterKeyHint="search"
              aria-invalid={Boolean(guestError)} aria-describedby={guestError ? "guest-nickname-error" : undefined}
              autoComplete="off" disabled={pending || finding} onChange={(event) => { setGuestInput(event.target.value); setFoundGuest(""); setGuestError(""); }}
              onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void searchGuest(); } }} />
            {guestError && <p id="guest-nickname-error" className="form-note error" role="alert">{guestError}</p>}
            {foundGuest ? <div className="roster-guest-match"><PlayerMark nickname={foundGuest} /><strong>{playerHandle(foundGuest)}</strong>
              <button type="button" className="button primary" onClick={() => void inviteGuest()} disabled={finding}>
                {finding ? "Отправляем…" : "Отправить приглашение"}
              </button></div>
              : <button type="button" className="button primary" onClick={() => void searchGuest()} disabled={finding || !guestInput.trim()}>
                {finding ? "Ищем…" : "Найти игрока"}</button>}
            <button type="button" className="button secondary" disabled={finding} onClick={() => guestDialog.current?.close()}>Закрыть</button>
          </dialog>
        </div>
      </div>
      <div className="roster-actions">
        <div className="roster-checkout">
          <h2>На старте</h2>
          {!confirmedCount && <p className="form-note">Выбери игроков из команды или пригласи гостей.</p>}
          <ul>{[...roster.members.filter(member => selected.includes(member.id)), ...accepted].map(member =>
            <li key={member.id}><Candidate nickname={member.nickname} previews={previews}
              role={"isCaptain" in member ? "Свой" : "Гость"} /></li>)}</ul>
          <dl>
            <div><dt>Готовы к старту</dt><dd aria-live="polite">{confirmedCount} / {max}</dd></div>
            <div><dt>Минимум игроков</dt><dd>{min}</dd></div>
            <div><dt>Приём заявок до</dt><dd><time dateTime={deadline}>{deadlineLabel}</time></dd></div>
          </dl>
        </div>
        <Feedback state={state} />
        {unresolvedGuests > 0 && <>
          <p className="form-note">Перед подтверждением дождитесь ответов гостей или уберите их из состава.</p>
          <button type="button" className="button secondary" disabled={pending || refreshing}
            onClick={() => startRefresh(() => router.refresh())}>{refreshing ? "Проверяем…" : "Проверить ответы гостей"}</button>
        </>}
        <button className="button secondary" type="submit" name="intent" value="save" disabled={pending}>Сохранить черновик</button>
        <button className="button primary" type="submit" name="intent" value="lock"
          disabled={pending || confirmedCount < min || unresolvedGuests > 0}>Подтвердить состав</button>
        {pending && <p className="form-note" role="status">Сохраняем состав…</p>}
      </div>
    </form>
  );
}

export function GuestResponse({ game, team }: { game: string; team: string }) {
  const [state, action, pending] = useActionState(
    (previous: RosterFeedback, form: FormData) => submitRosterAction(answerGuest.bind(null, game, team), previous, form), {},
  );
  return <form className="team-response" action={action} aria-busy={pending}>
    <div className="team-response-buttons">
      <button className="button secondary" name="answer" value="decline" disabled={pending}><Icon name="close" />Отклонить</button>
      <button className="button primary" name="answer" value="accept" disabled={pending}><Icon name="check" />Принять</button>
    </div>
    {pending ? <p className="form-note" role="status">Отправляем ответ…</p> : <Feedback state={state} />}
  </form>;
}
