"use client";

import { SuccessToast } from "@/components/success-toast";
import { SelectField } from "@/components/select-field";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { AdminFactor } from "./admin-factor";
import { normalizeHandle } from "@/lib/player-identity";
import { findPlayerByHandle } from "@/app/player-lookup";
import { changeCityAccess } from "./actions";
import { ControlDialog } from "./control-interactions";
import { RoleFields } from "./role-fields";

const operations = {
  appoint_self: { title: "Назначить себя комендантом", confirm: "Назначить себя" },
  invite: { title: "Назначить коменданта", confirm: "Отправить приглашение" },
  cancel_invite: { title: "Отменить приглашение", confirm: "Отменить приглашение" },
  revoke_admin: { title: "Отозвать права коменданта", confirm: "Отозвать права" },
  grant_author: { title: "Доступ организатора", confirm: "Сохранить доступ" },
  grant_owner: { title: "Главный администратор", confirm: "Сохранить назначение" },
  revoke_owner: { title: "Отозвать права главного администратора", confirm: "Отозвать права" },
  revoke_author: { title: "Отозвать доступ к конструктору", confirm: "Отозвать доступ" },
  grant_operator: { title: "Назначить диспетчера", confirm: "Назначить" },
  revoke_operator: { title: "Отозвать доступ к пульту", confirm: "Отозвать доступ" },
};

export function CityDecision({ action, label, slug, name, request, destination, player, game, games = [], assignment, cities, defaultCity,
  expiresAt, limit, title, adjustTerm }: {
  action: keyof typeof operations; label: ReactNode; slug?: string; name: string; request: string; destination: string;
  player?: string; game?: string; games?: { id: string; title: string }[];
  assignment?: { id: string; date: string }; cities?: { slug: string; name: string }[];
  defaultCity?: string; expiresAt?: string | null; limit?: number | null; title?: string; adjustTerm?: boolean;
}) {
  const form = useRef<HTMLFormElement>(null);
  const router = useRouter();
  const [nickname, setNickname] = useState("");
  const [reason, setReason] = useState("");
  const [lookup, setLookup] = useState<Awaited<ReturnType<typeof findPlayerByHandle>>>();
  const search = !player && ["invite", "grant_author", "grant_operator"].includes(action);
  const candidate = search ? normalizeHandle(nickname) : null;
  const isOperator = action === "grant_operator" || action === "revoke_operator";
  const danger = action.startsWith("revoke") || action === "cancel_invite";
  const info = adjustTerm ? { title: "Срок коменданта", confirm: "Сохранить срок" } : operations[action];
  const [state, submit, pending] = useActionState(async (previous: Awaited<ReturnType<typeof changeCityAccess>>, data: FormData) => {
    try {
      const result = await changeCityAccess(previous, data);
      if (result.notice) {
        setReason("");
        form.current?.closest("dialog")?.close();
      }
      return result;
    } catch { return { error: "Ответ не получен. Проверь текущее назначение перед повтором." }; }
  }, {});

  useEffect(() => {
    if (!candidate) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const found = await findPlayerByHandle(candidate);
        if (active) setLookup(found);
      } catch {
        if (active) setLookup({ error: "Не удалось найти игрока. Проверь связь." });
      }
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [candidate]);

  const context = {
    appoint_self: "Ты получишь полномочия коменданта. Назначение отразится в журнале.",
    invite: adjustTerm ? "Полномочия действуют до указанного срока." : "Права вступят в силу после принятия приглашения и подтверждения 2FA.",
    cancel_invite: "Приглашение больше нельзя будет принять.",
    revoke_admin: "Город останется без назначенного коменданта.",
    grant_author: "Допуск списывается после одобрения игры на модерации.",
    grant_owner: "Игрок получит доступ ко всем городам. Для назначения нужна подтверждённая двухфакторная защита у игрока.",
    revoke_owner: "У игрока закроется доступ к общему Командованию.",
    revoke_author: "Доступ к редактированию черновиков этого города будет отозван.",
    grant_operator: "Доступ к пульту откроется только для выбранного запуска.",
    revoke_operator: "Игрок потеряет доступ к пульту этого запуска.",
  }[action];

  return <><ControlDialog title={title ?? info.title} trigger={label} danger={danger} confirmation={danger} primary={action === "appoint_self"}>
    <form ref={form} action={submit} className="control-form" aria-busy={pending} onReset={event => event.preventDefault()}>
      <div className="control-form-context">
        <strong>{player ? `@${player}` : name}</strong>
        {player && name !== player && <small>{name}</small>}
      </div>
      <input type="hidden" name="action" value={action} /><input type="hidden" name="request" value={request} />
      {cities ? <SelectField label="Город" name="city" required fitTrigger defaultValue={defaultCity ?? ""}
        options={[{ value: "", label: "Выбрать город" }, ...cities.map(city => ({ value: city.slug, label: city.name }))]} />
        : slug && <input type="hidden" name="city" value={slug} />}
      {action === "revoke_admin" && assignment && <>
        <input type="hidden" name="commander" value={assignment.id} />
        <input type="hidden" name="assignedAt" value={assignment.date} />
        <label>Причина отзыва<textarea rows={3} name="reason" value={reason} onChange={event => setReason(event.target.value)}
          required minLength={3} maxLength={300} /></label>
      </>}
      {player && action !== "revoke_admin" && <input type="hidden" name="nickname" value={player} />}
      {search && <><label>Игровой ник<input name="nickname" value={nickname} autoCapitalize="none" autoComplete="off" required
        onChange={event => { setLookup(undefined); setNickname(event.target.value); }} /></label>
        {candidate && <p role="status">{lookup?.nickname ? `@${lookup.nickname} · ${lookup.city ?? "Город не указан"}` : lookup?.error ?? "Ищем игрока…"}</p>}</>}
      {isOperator && (game ? <input type="hidden" name="game" value={game} /> : <SelectField label="Игра" name="game" required fitTrigger
        options={[{ value: "", label: "Выбрать игру" }, ...games.map(item => ({ value: item.id, label: item.title }))]} />)}
      {(action === "invite" || action === "grant_author" || action === "grant_owner") &&
        <RoleFields limit={action === "grant_author" ? limit ?? 1 : undefined} expiresAt={expiresAt} />}
      <p className="control-form-hint">{context}</p>
      {state.mfa ? <AdminFactor destination={destination} automatic onVerified={() => form.current?.requestSubmit()} />
        : state.error && <p className="form-note error" role="alert">{state.error}</p>}
      <div className="control-dialog-actions"><button type="button" className="control-button" disabled={pending} onClick={() => form.current?.closest("dialog")?.close()}>Отмена</button>
        {state.conflict ? <button type="button" className="control-button is-primary" onClick={() => {
          form.current?.closest("dialog")?.close();
          router.refresh();
        }}>Обновить карточку</button> : <button type="submit" className={`control-button ${danger ? "is-danger" : "is-primary"}`} disabled={pending || search && (!candidate || lookup?.nickname !== candidate)
          || action === "revoke_admin" && (!assignment || reason.trim().length < 3)}>
          {pending ? "Сохраняем…" : info.confirm}
        </button>}</div>
    </form>
  </ControlDialog>{state.notice && <SuccessToast message={state.notice} event={state} />}</>;
}
