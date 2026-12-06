"use client";

import { useActionState, useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { PlayerMark } from "@/components/player-mark";
import { guestLabels, type RosterWorkspace } from "@/lib/game-registration";
import { normalizeHandle, playerHandle } from "@/lib/player-identity";
import { answerGuest, saveRoster, type RosterFeedback } from "./actions";

function Feedback({ state }: { state: RosterFeedback }) {
  if (state.error) return <p className="form-note error" role="alert">{state.error}</p>;
  if (state.notice) return <p className="form-note success" role="status">{state.notice}</p>;
  return null;
}

export function RosterForm({ game, roster, max }: {
  game: string; roster: NonNullable<RosterWorkspace["captainRoster"]>; max: number;
}) {
  const [state, action, pending] = useActionState(saveRoster.bind(null, game), {});
  const [view, setView] = useState<"members" | "guests">("members");
  const [selected, setSelected] = useState(() => roster.members.filter((member) => member.selected).map((member) => member.id));
  const [guests, setGuests] = useState(() => roster.guests.map(({ id }) => id));
  const [guestInput, setGuestInput] = useState("");
  const [guestError, setGuestError] = useState("");
  const [adding, setAdding] = useState(false);
  const count = selected.length + guests.length;

  useEffect(() => {
    const frame = requestAnimationFrame(() => setGuests((current) => current.map((token) =>
      roster.guests.find((guest) => guest.nickname === token)?.id ?? token)));
    return () => cancelAnimationFrame(frame);
  }, [roster.guests]);

  function addGuest() {
    const nickname = normalizeHandle(guestInput);
    if (!nickname) {
      setGuestError("Введите @ник гостя латиницей.");
    } else if (guests.includes(nickname)
      || roster.guests.some((guest) => guest.nickname === nickname && guests.includes(guest.id))) {
      setGuestError("Этот гость уже в списке.");
    } else if (count >= max) {
      setGuestError("В составе уже нет свободных мест.");
    } else {
      setGuests([...guests, nickname]);
      setGuestInput("");
      setGuestError("");
      setAdding(false);
    }
  }

  return (
    <form action={action} className="roster-form" aria-busy={pending}>
      <div className="roster-tabs" role="group" aria-label="Состав">
        <button type="button" aria-pressed={view === "members"} onClick={() => setView("members")}>Основной <span>{selected.length}/{roster.members.length}</span></button>
        <button type="button" aria-pressed={view === "guests"} onClick={() => setView("guests")}>Гости <span>{guests.length}</span></button>
      </div>
      <fieldset className="roster-members" hidden={view !== "members"} disabled={pending}>
        <legend className="sr-only">Игроки основного состава</legend>
        {roster.members.map(({ id, nickname, isCaptain }) => {
          const checked = selected.includes(id);
          return (
            <label key={id} className="roster-player">
              <PlayerMark nickname={nickname} /><span>{playerHandle(nickname)}{isCaptain && <small>Капитан</small>}</span>
              <input type="checkbox" name="members" value={id} checked={checked} disabled={!checked && count >= max}
                onChange={() => setSelected(checked ? selected.filter((item) => item !== id) : [...selected, id])} />
            </label>
          );
        })}
      </fieldset>
      {view === "members" && <button type="button" className="button secondary roster-add" disabled={pending || count >= max}
        onClick={() => { setView("guests"); setAdding(true); }}><Icon name="plus" />Добавить гостя</button>}
      <div className="roster-guests" hidden={view !== "guests"}>
        {guests.length > 0 && <ul>
          {guests.map((token) => {
            const existing = roster.guests.find((guest) => guest.id === token || guest.nickname === token);
            const nickname = existing ? existing.nickname : normalizeHandle(token);
            const label = playerHandle(nickname);
            return (
              <li key={token} className="roster-player">
                <PlayerMark nickname={nickname} />
                <span>{label}<small>{existing ? guestLabels[existing.status] : "Будет приглашён после сохранения"}</small></span>
                <input type="hidden" name="guests" value={existing?.id ?? token} />
                <button type="button" className="icon-button" disabled={pending} aria-label={`Убрать ${label}`}
                  onClick={() => setGuests(guests.filter((value) => value !== token))}><Icon name="close" /></button>
              </li>
            );
          })}
        </ul>}
        {!adding && <button type="button" className="button secondary roster-add" disabled={pending || count >= max}
          onClick={() => setAdding(true)}><Icon name="plus" />Добавить гостя</button>}
        {adding && <div className="auth-form">
          <label className="form-label" htmlFor="guest-nickname">@ник гостя</label>
          <input id="guest-nickname" className="field" maxLength={25} value={guestInput} autoCapitalize="none" spellCheck={false}
            autoComplete="off" disabled={pending} onChange={(event) => setGuestInput(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addGuest(); } }} />
          {guestError && <p className="form-note error" role="alert">{guestError}</p>}
          <button type="button" className="button secondary" onClick={addGuest}>Добавить в список</button>
        </div>}
      </div>
      <div className="roster-actions">
        <Feedback state={state} />
        <button className="button secondary" type="submit" name="intent" value="save" disabled={pending}>Сохранить черновик</button>
        <button className="button primary" type="submit" name="intent" value="lock" disabled={pending}>
          {pending ? "Сохраняем…" : "Подтвердить состав"}
        </button>
      </div>
    </form>
  );
}

export function GuestResponse({ game, team }: { game: string; team: string }) {
  const [state, action, pending] = useActionState(answerGuest.bind(null, game, team), {});
  return <form className="team-response" action={action} aria-busy={pending}>
    <div className="team-response-buttons">
      <button className="button secondary" name="answer" value="decline" disabled={pending}><Icon name="close" />Отклонить</button>
      <button className="button primary" name="answer" value="accept" disabled={pending}><Icon name="check" />Принять</button>
    </div>
    <Feedback state={state} />
  </form>;
}
