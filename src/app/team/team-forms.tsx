"use client";

import { useActionState } from "react";
import { answerInvite, createTeam, invitePlayer, type TeamActionState } from "./actions";

function Feedback({ state }: { state: TeamActionState }) {
  if (state.error) return <p className="form-note error" role="alert">{state.error}</p>;
  if (state.notice) return <p className="form-note success" role="status">{state.notice}</p>;
  return null;
}

export function TeamNameForm() {
  const [state, action, pending] = useActionState(createTeam, {});
  return (
    <form className="auth-form team-form" action={action} aria-busy={pending}>
      <label className="form-label" htmlFor="team-name">Название экипажа</label>
      <input className="field" id="team-name" name="team-name" minLength={3} maxLength={40} required />
      <button className="button primary" disabled={pending}>{pending ? "Создаём…" : "Создать экипаж"}</button>
      <Feedback state={state} />
    </form>
  );
}

export function InvitePlayerForm() {
  const [state, action, pending] = useActionState(invitePlayer, {});
  return (
    <form className="auth-form team-form" action={action} aria-busy={pending}>
      <label className="form-label" htmlFor="player-nickname">Никнейм игрока</label>
      <input className="field" id="player-nickname" name="player-nickname" autoComplete="off"
        minLength={3} maxLength={24} required />
      <button className="button primary" disabled={pending}>{pending ? "Отправляем…" : "Пригласить"}</button>
      <Feedback state={state} />
    </form>
  );
}

export function InviteResponseForm({ inviteId, canAccept }: { inviteId: string; canAccept: boolean }) {
  const [state, action, pending] = useActionState(answerInvite.bind(null, inviteId), {});
  return (
    <form className="team-response" action={action} aria-busy={pending}>
      <div className="team-response-buttons">
        {canAccept && <button className="button primary" name="answer" value="accept" disabled={pending}>Принять</button>}
        <button className="button secondary" name="answer" value="decline" disabled={pending}>Отклонить</button>
      </div>
      <Feedback state={state} />
    </form>
  );
}
