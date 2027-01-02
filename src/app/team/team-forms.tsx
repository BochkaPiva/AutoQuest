"use client";

import { SuccessToast } from "@/components/success-toast";
import { SelectField } from "@/components/select-field";
import Link from "next/link";
import Image from "next/image";
import { Check, ChevronDown, Crown, Search, ShieldCheck, UserRound } from "lucide-react";
import { teamCovers, teamTitles } from "@/lib/team-moderation";

import { useActionState, useState } from "react";
import { PlayerMark } from "@/components/player-mark";
import { playerHandle } from "@/lib/player-identity";
import { Icon } from "@/components/icons";
import { answerInvite, answerTeamApplication, applyToTeam, createTeam, manageTeam, type TeamActionState } from "./actions";
import { TeamPictureField } from "./team-picture-field";
import styles from "./team.module.css";

function Feedback({ state }: { state: TeamActionState }) {
  if (state.error) return <p className="form-note error" role="alert">{state.error}</p>;
  if (state.notice) return <SuccessToast message={state.notice} event={state} />;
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

export function TeamCardForm({ id, request, motto, picture, initials, name, cover, title, finishes }: {
  name: string; cover: string; title: string | null; finishes: number;
  id: string; request: string; motto: string | null; picture?: string; initials: string;
}) {
  const [state, action, pending] = useActionState(
    (previous: TeamActionState, form: FormData) => submitTeamAction(manageTeam.bind(null, id), previous, form), {},
  );
  const [banner, setBanner] = useState(teamCovers.find(item => item.id === cover) ?? teamCovers[0]);
  const available = teamTitles.filter(item => item.finishes <= finishes);
  const next = teamTitles.find(item => item.finishes > finishes);
  const [selected, setSelected] = useState<string>(available.find(item => item.id === title)?.id ?? "");
  return <>
    <div className={styles.editorCover}>
      <Image src={banner.src} alt="" fill sizes="(max-width: 720px) 100vw, 680px" />
      <div><h1>Карточка экипажа</h1><p>{name}{selected && " · " + available.find(item => item.id === selected)?.label}</p></div>
    </div>
    <form className={`${styles.editorPanel} ${styles.editorForm}`} aria-label="Редактирование карточки"
      action={action} aria-busy={pending} onReset={event => event.preventDefault()}>
      <input type="hidden" name="request" value={request} />
      <input type="hidden" name="operation" value="edit" />
      <fieldset className={styles.coverPicker} disabled={pending}>
        <legend>Обложка <small>· {banner.label}</small></legend>
        <div className={styles.coverChoices}>
          {teamCovers.map(item => <label key={item.id} title={item.label}>
            <Image src={item.src} alt="" fill sizes="155px" />
            <input type="radio" name="team-cover" value={item.id} aria-label={item.label}
              checked={banner.id === item.id} onChange={() => setBanner(item)} />
            {banner.id === item.id && <Check aria-hidden="true" />}
          </label>)}
        </div>
      </fieldset>
      <TeamPictureField picture={picture} initials={initials} busy={pending} />
      <MottoField motto={motto ?? ""} busy={pending} />
      <div className={styles.titleHint}>
        <input type="hidden" name="team-title" value={selected} />
        {available.length ? <SelectField label="Титул" value={selected || "none"} disabled={pending}
          onValueChange={value => setSelected(value === "none" ? "" : value)} options={[{ value: "none", label: "Без титула" },
            ...available.map(item => ({ value: item.id, label: item.label }))]} /> : <strong>Титул</strong>}
        {next && <small>«{next.label}» откроется после {next.finishes === 1 ? "первого финиша" : next.finishes + " финишей"} в утверждённых играх.</small>}
      </div>
      <Feedback state={state} />
      <div className={styles.editorActions}>
        <Link href="/team" className="button secondary">Отмена</Link>
        <button className="button primary" disabled={pending}>{pending ? "Сохраняем…" : "Сохранить карточку"}</button>
      </div>
    </form>
  </>;
}

export function TeamRoleForm({ id, request, members }: {
  id: string; request: string; members: { id: string; nickname: string | null; deputy: boolean }[];
}) {
  const [player, setPlayer] = useState("");
  const [query, setQuery] = useState("");
  const [transfer, setTransfer] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [feedback, setFeedback] = useState(false);
  const selected = members.find(member => member.id === player);
  const roster = members.filter(member =>
    playerHandle(member.nickname).toLowerCase().includes(query.trim().toLowerCase()));

  function select(next: string) {
    setPlayer(next);
    setTransfer(false);
    setConfirmed(false);
    setFeedback(false);
  }

  const [state, action, pending] = useActionState(async (previous: TeamActionState, form: FormData) => {
    const result = await submitTeamAction(manageTeam.bind(null, id), previous, form);
    if (!result.error) select("");
    setFeedback(true);
    return result.error ? result : { notice: "Роль обновлена." };
  }, {});

  return <div className={styles.roleList}>
    {members.length > 5 && <div className={styles.searchField}>
      <Search aria-hidden="true" />
      <input type="search" aria-label="Найти участника" placeholder="Поиск по нику" value={query} disabled={pending}
        onChange={event => { setQuery(event.target.value); select(""); }} />
    </div>}
    {!roster.length && <p role="status">Никого не нашли</p>}
    {feedback && !selected && <Feedback state={state} />}
    <ul aria-label="Выбери участника">{roster.map(member => {
      const expanded = member === selected;
      const RoleIcon = member.deputy ? UserRound : ShieldCheck;
      return <li key={member.id}>
        <button type="button" className={styles.person} aria-expanded={expanded} disabled={pending}
          onClick={() => select(expanded ? "" : member.id)}>
          <PlayerMark nickname={member.nickname} />
          <span className={styles.roleName}><strong>{playerHandle(member.nickname)}</strong>
            <small>{member.deputy ? "Заместитель" : "Участник"}</small></span>
          <ChevronDown size={18} aria-hidden="true" />
        </button>
        {expanded && <form className={`${styles.editorForm} ${styles.roleActions}`}
          action={action} aria-busy={pending} onReset={event => event.preventDefault()}>
          <input type="hidden" name="request" value={request} />
          <input type="hidden" name="player" value={member.id} />
          <input type="hidden" name="operation" value={transfer ? "transfer" : member.deputy ? "demote" : "promote"} />
          {transfer ? <>
            <label className={styles.transfer}>
              <input type="checkbox" name="confirm-transfer" required checked={confirmed} disabled={pending}
                onChange={event => setConfirmed(event.target.checked)} />
              <span>Передаю капитанство {playerHandle(member.nickname)} и становлюсь участником без прав управления.</span>
            </label>
            <button type="submit" className="button primary" disabled={!confirmed || pending}>
              {pending ? "Сохраняем…" : "Подтвердить передачу"}
            </button>
            <button type="button" className="button secondary" disabled={pending} onClick={() => select(member.id)}>Отмена</button>
          </> : <>
            <button type="submit" className={styles.roleAction} disabled={pending}>
              <RoleIcon size={20} aria-hidden="true" />
              {pending ? "Сохраняем…" : member.deputy ? "Сделать участником" : "Назначить заместителем"}
            </button>
            <p>{member.deputy ? "Потеряет право менять состав и приглашать игроков." :
              "Сможет приглашать игроков, принимать заявки и менять состав на игру."}</p>
            <button type="button" className={styles.roleAction} disabled={pending}
              onClick={() => { setFeedback(false); setTransfer(true); }}>
              <Crown size={20} aria-hidden="true" />Передать капитанство
            </button>
          </>}
          {feedback && state.error && <Feedback state={state} />}
        </form>}
      </li>;
    })}</ul>
  </div>;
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
