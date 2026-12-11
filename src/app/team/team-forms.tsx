"use client";

import { SelectField } from "@/components/select-field";
import Link from "next/link";

import { useActionState, useState } from "react";
import { Icon } from "@/components/icons";
import { answerInvite, answerTeamApplication, applyToTeam, createTeam, manageTeam, type TeamActionState } from "./actions";
import { TeamPictureField } from "./team-picture-field";
import styles from "./team.module.css";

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
    <form className={styles.editorForm} action={action} aria-busy={pending} onReset={(event) => event.preventDefault()}>
      <input type="hidden" name="request" value={request} />
      <label>Название экипажа
        <input className="field" name="team-name" minLength={3} maxLength={40} required
          readOnly={pending} value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <MottoField busy={pending} />
      <TeamPictureField busy={pending} />
      <button className="button primary" disabled={pending}>{pending ? "Отправляем…" : "Отправить заявку"}</button>
      <Feedback state={state} />
    </form>
  );
}

function MottoField({ motto = "", busy }: { motto?: string; busy: boolean }) {
  const [value, setValue] = useState(motto);
  return <label>Девиз <small>необязательно</small>
    <input className="field" name="team-motto" value={value} onChange={event => setValue(event.target.value)}
      maxLength={120} readOnly={busy} placeholder="Фраза, по которой вас узнают" />
  </label>;
}

export function TeamCardForm({ id, request, motto, picture, initials }: {
  id: string; request: string; motto: string | null; picture?: string; initials: string;
}) {
  const [state, action, pending] = useActionState(
    (previous: TeamActionState, form: FormData) => submitTeamAction(manageTeam.bind(null, id), previous, form), {},
  );
  return <form className={styles.editorForm} action={action} aria-busy={pending} onReset={event => event.preventDefault()}>
    <input type="hidden" name="request" value={request} />
    <input type="hidden" name="operation" value="edit" />
    <TeamPictureField picture={picture} initials={initials} busy={pending} />
    <MottoField motto={motto ?? ""} busy={pending} />
    <Feedback state={state} />
    <div className={styles.editorActions}>
      <Link href="/team" className="button secondary">Отмена</Link>
      <button className="button primary" disabled={pending}>{pending ? "Сохраняем…" : "Сохранить карточку"}</button>
    </div>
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
    <SelectField label="Игрок" className="form-label" name="player" fitTrigger value={selected.id} onValueChange={next => {
      setPlayer(next);
      setOperation(members.find(member => member.id === next)?.deputy ? "demote" : "promote");
    }} options={members.map(member => ({
      value: member.id,
      label: `${member.nickname ? `@${member.nickname}` : "Игрок"}${member.deputy ? " · Заместитель" : ""}`,
    }))} />
    <SelectField label="Действие" className="form-label" name="operation" fitTrigger
      value={operation === "transfer" ? operation : selected.deputy ? "demote" : "promote"} onValueChange={setOperation}
      options={[
        selected.deputy ? { value: "demote", label: "Снять с должности" } : { value: "promote", label: "Назначить заместителем" },
        { value: "transfer", label: "Передать капитанство" },
      ]} />
    {operation === "transfer" && <label><input type="checkbox" name="confirm-transfer" required /> Подтверждаю передачу капитанства</label>}
    <button className="button primary" disabled={pending}>{pending ? "Сохраняем…" :
      operation === "transfer" ? "Передать капитанство" : "Обновить роль"}</button>
    <Feedback state={state} />
  </form>;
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
