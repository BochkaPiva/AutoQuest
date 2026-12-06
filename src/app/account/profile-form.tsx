"use client";

import { useActionState, useId, useState } from "react";
import { Icon } from "@/components/icons";
import { normalizeHandle, type PlayerCity, type PlayerProfile } from "@/lib/player-identity";
import { saveProfile } from "./actions";

export function ProfileForm({ profile, cities, next = null }: {
  profile: PlayerProfile | null; cities: PlayerCity[]; next?: string | null;
}) {
  const [feedback, action, pending] = useActionState(saveProfile.bind(null, next), {});
  const [nickname, setNickname] = useState(profile?.nickname ?? "");
  const [city, setCity] = useState(profile?.home_city ?? "");
  const [name, setName] = useState(profile?.display_name ?? "");
  const id = useId();
  const issue = feedback.issue;
  const setup = next !== null;

  return (
    <form action={action} className="identity-form" aria-busy={pending} onReset={(event) => event.preventDefault()}>
      <div className="identity-field">
        <label htmlFor={`${id}-nickname`}>Игровой ник</label>
        <div className="identity-handle-input">
          <span aria-hidden="true">@</span>
          <input id={`${id}-nickname`} name="nickname" className="field" placeholder="nightshift"
            autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={25}
            value={nickname} onChange={(event) => setNickname(event.target.value)}
            onBlur={() => setNickname(normalizeHandle(nickname) ?? nickname)}
            aria-invalid={issue?.field === "nickname" || undefined} aria-describedby={`${id}-nickname-note`} />
        </div>
        <p id={`${id}-nickname-note`} className={`form-note ${issue?.field === "nickname" ? "error" : ""}`}
          role={issue?.field === "nickname" ? "alert" : undefined}>
          {issue?.field === "nickname" ? issue.message : "3–24 латинские буквы, цифры или знак _."}
        </p>
      </div>
      <div className="identity-field">
        <label htmlFor={`${id}-city`}>Город для афиши</label>
        <div className="identity-select">
          <Icon name="pin" />
          <select id={`${id}-city`} name="city" className="field" required
            value={city} onChange={(event) => setCity(event.target.value)}
            aria-invalid={issue?.field === "city" || undefined} aria-describedby={issue?.field === "city" ? `${id}-city-error` : undefined}>
            <option value="" disabled>Выберите город</option>
            {cities.map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}
          </select>
          <Icon name="chevron" />
        </div>
        {issue?.field === "city" && <p id={`${id}-city-error`} className="form-note error" role="alert">{issue.message}</p>}
      </div>
      {!setup && <div className="identity-field">
        <label htmlFor={`${id}-name`}>Имя <span>по желанию</span></label>
        <input id={`${id}-name`} name="display-name" className="field" autoComplete="given-name" maxLength={40}
          value={name} onChange={(event) => setName(event.target.value)} aria-invalid={issue?.field === "name" || undefined} />
        {issue?.field === "name" && <p className="form-note error" role="alert">{issue.message}</p>}
      </div>}
      {issue?.field === "form" && <p className="form-note error" role="alert">{issue.message}</p>}
      {feedback.saved && <p className="form-note success" role="status">Профиль сохранён.</p>}
      <button type="submit" className="button primary" disabled={pending || !cities.length}>
        {pending ? "Сохраняем…" : setup ? "Создать профиль" : "Сохранить профиль"}{setup && <Icon name="arrow" />}
      </button>
    </form>
  );
}
