"use client";

import { SuccessToast } from "@/components/success-toast";
import Link from "next/link";
import { SelectField } from "@/components/select-field";
import { WorkspaceLink } from "@/components/workspace-transition";
import { useActionState, useEffect, useRef, useState } from "react";
import { Bell, ChevronRight, ClipboardCheck, LayoutGrid, MapPin, Plus, Route, ShieldCheck } from "lucide-react";
import { cityActions, type CityAction, type CityAdministration } from "@/lib/city-administration";
import { commandNotificationsPath } from "@/lib/command-notifications";
import { normalizeHandle, playerHandle } from "@/lib/player-identity";
import { PlayerMark } from "@/components/player-mark";
import { findPlayerByHandle } from "@/app/player-lookup";
import { addManagedCity, changeCityAccess } from "./actions";
import { countLabel } from "@/lib/count-label";
import { auditLabel, journalDate, when } from "./control-data";
import { RoleFields, roleTerm } from "./role-fields";
import { ControlDialog } from "./control-interactions";
import { AdminFactor } from "./admin-factor";
import { RemoveGame } from "../remove-game";

const destination = "/operations/admin";
type City = CityAdministration["cities"][number];
export type CityEvent = { id: string; at: string; action: CityAction | "create_city"; actor: string | null; player: string | null };
const teamActions: CityAction[] = ["grant_author", "revoke_author", "grant_operator", "revoke_operator"];

function Feedback({ state, onVerified }: { state: Awaited<ReturnType<typeof changeCityAccess>>; onVerified?: () => void }) {
  return state.mfa ? <AdminFactor destination={destination} automatic onVerified={onVerified} />
    : state.error ? <p className="form-note error" role="alert">{state.error}</p>
    : state.notice ? <SuccessToast message={state.notice} event={state} /> : null;
}

export function CityList({ cities, selected }: { cities: City[]; selected?: string }) {
  const [search, setSearch] = useState("");
  const visible = cities.filter(city => city.name.toLocaleLowerCase("ru").includes(search.trim().toLocaleLowerCase("ru")));
  return <aside className="city-list" aria-label="Города">
    <h2>Города <small>{cities.length}</small></h2>
    <input className="field" type="search" aria-label="Найти город" placeholder="Найти город"
      value={search} onChange={event => setSearch(event.target.value)} />
    <nav aria-label="Управление городами">{visible.map(city => <Link key={city.slug} href={`?city=${city.slug}`}
      aria-current={city.slug === selected ? "page" : undefined}>
      <MapPin size={17} /><span><strong>{city.name}</strong><small>{city.admin ? "Комендант назначен" : "Нет коменданта"}</small></span><ChevronRight size={17} />
    </Link>)}</nav>
    {!visible.length && <p className="form-note">Город не найден.</p>}
  </aside>;
}

export function AddCity() {
  const form = useRef<HTMLFormElement>(null);
  const [state, submit, pending] = useActionState(addManagedCity, {});
  return <ControlDialog title="Добавить город" trigger={<><Plus aria-hidden="true" />Добавить город</>}>
      <form ref={form} className="control-form" action={submit} aria-busy={pending} onReset={event => event.preventDefault()}>
        <label>Название<input className="field" name="name" required maxLength={100} /></label>
        <label>Код города<input className="field" name="slug" required maxLength={63} placeholder="omsk" autoCapitalize="none" /></label>
        <label>Часовой пояс<input className="field" name="time-zone" required maxLength={100} placeholder="Asia/Omsk" /></label>
        <Feedback state={state} onVerified={() => form.current?.requestSubmit()} />
        <div className="control-dialog-actions">
          <button type="button" className="control-button" disabled={pending} onClick={() => form.current?.closest("dialog")?.close()}>Отмена</button>
          <button type="submit" className="control-button is-primary" disabled={pending}>{pending ? "Добавляем…" : "Добавить"}</button>
        </div>
      </form>
  </ControlDialog>;
}

export function CityInvites({ invites, fresh }: { invites: CityAdministration["invites"]; fresh: boolean }) {
  const [state, submit, pending] = useActionState(changeCityAccess, {});
  const [confirmation, setConfirmation] = useState<string | null>(null);
  return <section className="city-access-section" aria-label="Городские назначения">
    {invites.map(invite => <form action={submit} key={invite.id} className="city-access-form">
      <header><p className="city-kicker">Приглашение</p><h2>Стать комендантом</h2><p>{invite.city} · Командование MADZONE</p></header>
      <h3>Что будет доступно</h3>
      <ul className="city-rights">
        <li><LayoutGrid size={18} /><div><strong>Игры города</strong><small>Создание и проведение</small></div></li>
        <li><Route size={18} /><div><strong>Пульт диспетчера</strong><small>Управление запусками города</small></div></li>
      </ul>
      <p className="city-factor" data-ready={fresh}><ShieldCheck size={18} />
        {fresh ? "Второй фактор подтверждён." : "Для принятия назначения подтвердите второй фактор."}</p>
      <input type="hidden" name="invite" value={invite.id} />
      {confirmation === invite.id ? <div className="city-access-buttons">
        <button className="button secondary" type="button" onClick={() => setConfirmation(null)}>Отмена</button>
        <button className="button secondary" type="submit" name="action" value="decline" disabled={pending}>Отказаться от назначения</button>
      </div> : <div className="city-access-buttons">
        <button className="button secondary" type="button" onClick={() => setConfirmation(invite.id)}>Отказаться</button>
        {fresh ? <button className="button primary" type="submit" name="action" value="accept" disabled={pending}>Подтвердить</button>
          : <AdminFactor className="button primary" destination={destination} />}
      </div>}
    </form>)}
    <Feedback state={state} />
  </section>;
}

export function CityAccess({ city, owner, view, history, request }: {
  city: City; owner: boolean; view?: string; history: CityEvent[] | null; request: string;
}) {
  const form = useRef<HTMLFormElement>(null);
  const options = owner ? ([
    "invite", ...(city.pending ? ["cancel_invite"] : []), ...(city.admin ? ["revoke_admin"] : []),
    ...(!city.pending && !city.admin ? ["appoint_self"] : []), ...teamActions,
  ] as CityAction[]) : teamActions;
  const [action, setAction] = useState<CityAction | "">(owner ? "invite" : "");
  const [state, submit, pending] = useActionState(changeCityAccess, {});
  const operator = action === "grant_operator" || action === "revoke_operator";
  const [nickname, setNickname] = useState("");
  const [lookup, setLookup] = useState<Awaited<ReturnType<typeof findPlayerByHandle>>>();
  const candidate = action === "invite" ? normalizeHandle(nickname) : null;
  useEffect(() => {
    if (!candidate) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const result = await findPlayerByHandle(candidate);
        if (active) setLookup(result);
      } catch {
        if (active) setLookup({ error: "Не удалось найти игрока. Проверьте связь." });
      }
    }, 350);
    return () => { active = false; window.clearTimeout(timer); };
  }, [candidate]);
  return <section className="city-access-section" aria-labelledby="selected-city">
    <header>
      <h2 id="selected-city">{city.name}</h2>
      <p>Управление городом</p>
    </header>
    <section className="city-summary">
      <h3>Назначения</h3>
      <p>{city.admin ? `@${city.admin} · Комендант` : "Комендант не назначен"}</p>
      {city.pending && <p className="city-awaiting">@{city.pending} · Ожидает ответа</p>}
    </section>
    <nav className="city-shortcuts" aria-label="Действия города">
      <WorkspaceLink href="/operations/builder"><LayoutGrid size={18} aria-hidden="true" />Конструктор игр<ChevronRight size={17} aria-hidden="true" /></WorkspaceLink>
      <WorkspaceLink href="/operations"><LayoutGrid size={18} aria-hidden="true" />Диспетчерская<ChevronRight size={17} aria-hidden="true" /></WorkspaceLink>
      <Link href={`?section=game_review&city=${city.slug}`}><ClipboardCheck size={18} />Модерация игр<ChevronRight size={17} /></Link>
      <Link href={commandNotificationsPath}><Bell size={18} aria-hidden="true" />Уведомления<ChevronRight size={17} aria-hidden="true" /></Link>
      <Link href={`?city=${city.slug}&view=history`}><ShieldCheck size={18} />Журнал назначений<ChevronRight size={17} /></Link>
      <Link href={`?city=${city.slug}&view=assign`}><Plus size={18} />Назначить игрока<ChevronRight size={17} /></Link>
    </nav>
    {view === "history" && <section className="city-history" aria-label="Журнал назначений">
      <h3>Журнал назначений</h3>
      {history === null ? <p className="form-note">Журнал недоступен.</p> : !history.length ? <p className="form-note">Записей пока нет.</p> :
        <ul>{history.map(event => <li key={event.id}><strong>{cityActions[event.action as CityAction] ?? auditLabel(event.action)}</strong>
          <small>{[event.actor && `@${event.actor}`, event.player && `@${event.player}`].filter(Boolean).join(" → ")}</small>
          <small><time dateTime={event.at}>{journalDate(event.at)} · {when(event.at, "Asia/Omsk", "time")} (Омск)</time></small></li>)}</ul>}
    </section>}
    <div className="city-access-counters">
      <span>{countLabel(city.teams.length, "команда", "команды", "команд")}</span>
      <span>{countLabel(city.authors.length, "картограф", "картографа", "картографов")}</span>
      <span>{countLabel(city.games.length, "игра", "игры", "игр")}</span>
    </div>
    {view === "assign" && <form ref={form} className="city-access-form city-assignment-form" action={submit} aria-busy={pending}
      onReset={event => event.preventDefault()}>
      <h3>Назначить игрока</h3>
      <input type="hidden" name="city" value={city.slug} />
      <input type="hidden" name="request" value={request} />
      <SelectField label="Роль и действие" name="action" value={action} onValueChange={value => setAction(value as CityAction)} required
        options={[{ value: "", label: "Выберите действие" }, ...options.map(value => ({ value, label: cityActions[value] }))]} />
      {action && action !== "cancel_invite" && action !== "revoke_admin" && action !== "appoint_self" &&
        <label>Игровой ник<input className="field" name="nickname" autoComplete="off" autoCapitalize="none" spellCheck={false}
          value={nickname} onChange={event => { setLookup(undefined); setNickname(event.target.value); }} required /></label>}
      {candidate && <div className="city-candidate" role="status">{lookup?.nickname ? <>
        <PlayerMark nickname={lookup.nickname} /><span><strong>{playerHandle(lookup.nickname)}</strong><small>{lookup.city}</small></span>
      </> : lookup?.error || "Ищем игрока…"}</div>}
      {operator && <SelectField label="Игра" name="game" required
        options={[{ value: "", label: "Выберите игру" }, ...city.games.map(game => ({ value: game.id, label: game.title }))]} />}
      {action === "invite" && <p className="city-factor"><ShieldCheck size={18} />Назначение вступит в силу после принятия и подтверждения 2FA.</p>}
      {(action === "grant_author" || action === "invite") && <RoleFields key={`${action}:${nickname}`}
        limit={action === "grant_author" ? city.authorGrants?.find(grant => grant.nickname === normalizeHandle(nickname))?.remaining ?? 1 : undefined}
        expiresAt={city.authorGrants?.find(grant => grant.nickname === normalizeHandle(nickname))?.expiresAt} />}
      <Feedback state={state} onVerified={() => form.current?.requestSubmit()} />
      {action && <button className="button primary" disabled={pending || action === "invite" && lookup?.nickname !== candidate}>{pending ? "Подтверждаем…" :
        action === "invite" ? "Отправить приглашение" : cityActions[action]}</button>}
    </form>}
    <div className="city-access-directory">
      {city.games.length>0 && <details><summary>Игры города</summary><ul>
        {city.games.map(game=><li key={game.id} className="city-game-item">
          <Link href={`/games/${game.id}`}>{game.title}</Link>
          <RemoveGame target={game.id} title={game.title} destination={`/operations/admin?city=${city.slug}`}/>
        </li>)}
      </ul></details>}
      {city.teams.length > 0 && <details><summary>Команды</summary><ul>{city.teams.map(team => <li key={team}>{team}</li>)}</ul></details>}
      {city.authors.length > 0 && <details><summary>Организаторы</summary><ul>{city.authors.map(author => {
        const grant = city.authorGrants?.find(entry => entry.nickname === author);
        return <li key={author}>@{author}{grant && ` · ${grant.remaining == null ? "Без лимита" : `Осталось игр ${grant.remaining}`} · ${roleTerm(grant.expiresAt)}`}</li>;
      })}</ul></details>}
      {city.games.some(game => game.operators.length) && <details><summary>Диспетчеры игр</summary><ul>
        {city.games.filter(game => game.operators.length).map(game => <li key={game.id}>{game.title} · {game.operators.map(nick => `@${nick}`).join(", ")}</li>)}
      </ul></details>}
    </div>
  </section>;
}
