"use client";

import { useActionState, useState } from "react";
import { Icon } from "@/components/icons";
import { answerInvite, answerTeamApplication, applyToTeam, createTeam, invitePlayer, manageTeam, type TeamActionState } from "./actions";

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

export function TeamNameForm({ request }: { request: string }) {
  const [name, setName] = useState("");
  const [state, action, pending] = useActionState(
    (previous: TeamActionState, form: FormData) => submitTeamAction(createTeam, previous, form), {},
  );
  return (
    <form className="auth-form team-form" action={action} aria-busy={pending} onReset={(event) => event.preventDefault()}>
      <input type="hidden" name="request" value={request} />
      <label className="form-label" htmlFor="team-name">Название экипажа</label>
      <input className="field" id="team-name" name="team-name" minLength={3} maxLength={40} required
        readOnly={pending} value={name} onChange={(event) => setName(event.target.value)} />
      <TeamCardFields />
      <button className="button primary" disabled={pending}>{pending ? "Отправляем…" : "Отправить заявку"}</button>
      <Feedback state={state} />
    </form>
  );
}

function TeamCardFields({ motto }: { motto?: string }) {
  return <>
    <label className="form-label">Девиз <small>необязательно</small><input className="field" name="team-motto"
      defaultValue={motto} maxLength={120} /></label>
    <label className="form-label">Эмблема <small>JPG, PNG или WebP до 800 КБ</small>
      <input className="field" type="file" name="team-picture" accept="image/jpeg,image/png,image/webp" /></label>
  </>;
}

export function TeamCardForm({ id, request, motto, hasPicture }: {
  id: string; request: string; motto: string | null; hasPicture: boolean;
}) {
  const [state, action, pending] = useActionState(manageTeam.bind(null, id), {});
  return <form className="auth-form team-form" action={action} aria-busy={pending} onReset={event => event.preventDefault()}>
    <input type="hidden" name="request" value={request} />
    <input type="hidden" name="operation" value="edit" />
    <TeamCardFields motto={motto ?? ""} />
    {hasPicture && <label><input type="checkbox" name="remove-picture" /> Убрать эмблему</label>}
    <button className="button primary" disabled={pending}>{pending ? "Сохраняем…" : "Сохранить карточку"}</button>
    <Feedback state={state} />
  </form>;
}

export function TeamRoleForm({ id, request, members }: {
  id: string; request: string; members: { id: string; nickname: string | null; deputy: boolean }[];
}) {
  const [state, action, pending] = useActionState(manageTeam.bind(null, id), {});
  const [player, setPlayer] = useState("");
  const [operation, setOperation] = useState("promote");
  const selected = members.find(member => member.id === player) ?? members[0];
  return <form className="auth-form team-form" action={action} aria-busy={pending}>
    <input type="hidden" name="request" value={request} />
    <label className="form-label">Игрок<select className="field" name="player" value={selected.id} onChange={event => {
      setPlayer(event.target.value);
      setOperation(members.find(member => member.id === event.target.value)?.deputy ? "demote" : "promote");
    }}>
      {members.map(member => <option key={member.id} value={member.id}>{member.nickname ? `@${member.nickname}` : "Игрок"}
        {member.deputy ? " · Заместитель" : ""}</option>)}
    </select></label>
    <label className="form-label">Действие<select className="field" name="operation"
      value={operation === "transfer" ? operation : selected.deputy ? "demote" : "promote"} onChange={event => setOperation(event.target.value)}>
      {selected.deputy ? <option value="demote">Снять с должности</option> : <option value="promote">Назначить заместителем</option>}
      <option value="transfer">Передать капитанство</option>
    </select></label>
    {operation === "transfer" && <label><input type="checkbox" name="confirm-transfer" required /> Подтверждаю передачу капитанства</label>}
    <button className="button primary" disabled={pending}>{pending ? "Сохраняем…" :
      operation === "transfer" ? "Передать капитанство" : "Обновить роль"}</button>
    <Feedback state={state} />
  </form>;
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

export function ApplyToTeamForm({ team }: { team: string }) {
  const [state, action, pending] = useActionState(applyToTeam.bind(null, team), {});
  return <form action={action} aria-busy={pending}>
    <button className="button secondary" disabled={pending}>{pending ? "Отправляем…" : "Подать заявку"}</button>
    <Feedback state={state} />
  </form>;
}

export function InviteResponseForm({ inviteId, canAccept, application = false }: { inviteId: string; canAccept: boolean; application?: boolean }) {
  const reply = application ? answerTeamApplication : answerInvite;
  const [state, action, pending] = useActionState(
    (previous: TeamActionState, form: FormData) => submitTeamAction(reply.bind(null, inviteId), previous, form), {},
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
