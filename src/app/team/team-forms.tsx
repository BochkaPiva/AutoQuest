"use client";

import { useActionState, useState } from "react";
import { Icon } from "@/components/icons";
import { answerInvite, createTeam, invitePlayer, type TeamActionState } from "./actions";

function Feedback({ state }: { state: TeamActionState }) {
  if (state.error) return <p className="form-note error" role="alert">{state.error}</p>;
  if (state.notice) return <p className="form-note success" role="status">{state.notice}</p>;
  return null;
}

async function submitTeamAction(
  action: (state: TeamActionState, form: FormData) => Promise<TeamActionState>,
  state: TeamActionState,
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

export function TeamNameForm() {
  const [name, setName] = useState("");
  const [state, action, pending] = useActionState(
    (previous: TeamActionState, form: FormData) => submitTeamAction(createTeam, previous, form), {},
  );
  return (
    <form className="auth-form team-form" action={action} aria-busy={pending} onReset={(event) => event.preventDefault()}>
      <label className="form-label" htmlFor="team-name">Название экипажа</label>
      <input className="field" id="team-name" name="team-name" minLength={3} maxLength={40} required
        readOnly={pending} value={name} onChange={(event) => setName(event.target.value)} />
      <button className="button primary" disabled={pending}>{pending ? "Создаём…" : "Создать экипаж"}</button>
      <Feedback state={state} />
    </form>
  );
}

export function InvitePlayerForm() {
  const [nickname, setNickname] = useState("");
  const [state, action, pending] = useActionState(async (previous: TeamActionState, form: FormData) => {
    const result = await submitTeamAction(invitePlayer, previous, form);
    if (result.notice) setNickname("");
    return result;
  }, {});
  return (
    <form className="auth-form team-form" action={action} aria-busy={pending} onReset={(event) => event.preventDefault()}>
      <label className="form-label" htmlFor="player-nickname">@ник игрока</label>
      <input className="field" id="player-nickname" name="player-nickname" autoComplete="off"
        minLength={3} maxLength={25} autoCapitalize="none" spellCheck={false} required readOnly={pending}
        value={nickname} onChange={(event) => setNickname(event.target.value)} />
      <button className="button primary" disabled={pending}>{pending ? "Отправляем…" : "Пригласить"}</button>
      <Feedback state={state} />
    </form>
  );
}

export function InviteResponseForm({ inviteId, canAccept }: { inviteId: string; canAccept: boolean }) {
  const [state, action, pending] = useActionState(
    (previous: TeamActionState, form: FormData) => submitTeamAction(answerInvite.bind(null, inviteId), previous, form), {},
  );
  return (
    <form className="team-response" action={action} aria-busy={pending}>
      <div className="team-response-buttons">
        <button className="button secondary" name="answer" value="decline" disabled={pending}><Icon name="close" />Отклонить</button>
        {canAccept && <button className="button primary" name="answer" value="accept" disabled={pending}><Icon name="check" />Принять</button>}
      </div>
      {pending ? <p className="form-note" role="status">Отправляем ответ…</p> : <Feedback state={state} />}
    </form>
  );
}
