"use client";

import Link from "next/link";
import Image from "next/image";
import { useActionState, useEffect, useRef, useState } from "react";
import { ArrowRight, AtSign, Check, ChevronDown, ArrowLeft, LoaderCircle, MapPin, User } from "lucide-react";
import { EntryBack } from "@/components/entry-shell";
import { normalizeHandle, type PlayerCity, type PlayerProfile } from "@/lib/player-identity";
import type { EntryDocument } from "@/lib/supabase/entry-documents";
import { saveProfile, signOut, type ProfileFeedback } from "../actions";
import { clearOfflineRoomSessions } from "@/lib/room-offline";
import { CityPicker } from "./city-picker";

type Step = 1 | 2 | 3;
type Draft = { nickname: string; city: string; name: string };
type CheckResult = { handle: string; state: "available" | "taken" | "error" };

function stepFromUrl(): Step | null {
  const step = new URLSearchParams(location.search).get("step");
  return step === "1" ? 1 : step === "2" ? 2 : step === "3" ? 3 : null;
}

function setStepUrl(step: Step, replace: boolean, previous?: Step) {
  const url = new URL(location.href);
  url.searchParams.set("step", String(step));
  if (replace) history.replaceState(history.state, "", url);
  else history.pushState({ ...history.state, madzoneWizardBack: previous }, "", url);
}

function readDraft(key: string): Partial<Draft & { step: Step }> {
  try {
    const data = JSON.parse(sessionStorage.getItem(key) ?? "{}");
    return data && typeof data === "object" ? data : {};
  } catch { return {}; }
}

export function ProfileSetup({ next, welcome, profile, draftKey, documents }: {
  next: string; welcome: string; profile: PlayerProfile | null; draftKey: string; documents: EntryDocument[];
}) {
  const [feedback, save, pending] = useActionState(async (previous: ProfileFeedback, form: FormData): Promise<ProfileFeedback> => {
    try { return await saveProfile(next, previous, form); }
    catch { return { issue: { field: "form", message: "Связь пропала. Черновик сохранён, повтори попытку." } }; }
  }, {} as ProfileFeedback);
  const [step, setStep] = useState<Step>(1);
  const [ready, setReady] = useState(false);
  const [draft, setDraft] = useState<Draft>({
    nickname: profile?.nickname ?? "", city: profile?.home_city ?? "", name: profile?.display_name ?? "",
  });
  const [backward, setBackward] = useState(false);
  const [availability, setAvailability] = useState<CheckResult>();
  const [handleAttempt, setHandleAttempt] = useState(0);
  const [cityAttempt, setCityAttempt] = useState(0);
  const [cities, setCities] = useState<PlayerCity[] | null>(null);
  const [cityError, setCityError] = useState(false);
  const [picker, setPicker] = useState(false);
  const [accepted, setAccepted] = useState<Record<string, string>>({});
  const cityButton = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef<Step>(1);
  const handle = normalizeHandle(draft.nickname);
  const currentCity = cities?.find(({ slug }) => slug === draft.city);
  const status = handle ? availability?.handle === handle ? availability.state : "checking" : "idle";
  const required = documents.filter(({ kind }) => kind !== "privacy");

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const saved = readDraft(draftKey);
      const nextDraft = {
        nickname: typeof saved.nickname === "string" ? saved.nickname.slice(0, 25) : profile?.nickname ?? "",
        city: typeof saved.city === "string" ? saved.city.slice(0, 63) : profile?.home_city ?? "",
        name: typeof saved.name === "string" ? saved.name.slice(0, 80) : profile?.display_name ?? "",
      };
      const requested = stepFromUrl() ?? saved.step ?? 1;
      const restored = !normalizeHandle(nextDraft.nickname) ? 1 : requested === 3 && nextDraft.city ? 3 : requested >= 2 ? 2 : 1;
      setDraft(nextDraft);
      previousStep.current = restored;
      setStep(restored);
      setStepUrl(restored, true);
      setReady(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [draftKey, profile?.nickname, profile?.home_city, profile?.display_name]);

  useEffect(() => {
    if (!ready) return;
    try { sessionStorage.setItem(draftKey, JSON.stringify({ ...draft, step })); } catch {}
  }, [draft, draftKey, ready, step]);

  useEffect(() => {
    if (!ready) return;
    const restore = () => {
      const requested = stepFromUrl() ?? 1;
      const target = !handle ? 1 : requested === 3 && !draft.city ? 2 : requested;
      setBackward(target < previousStep.current);
      previousStep.current = target;
      setPicker(false);
      setStep(target);
      if (target !== requested) setStepUrl(target, true);
    };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [ready, handle, draft.city]);

  useEffect(() => {
    if (!ready || !handle) return;
    const request = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const reply = await fetch(`/api/onboarding?${new URLSearchParams({ handle })}`, {
          signal: AbortSignal.any([request.signal, AbortSignal.timeout(8000)]),
        });
        if (!reply.ok) throw new Error();
        const { available } = await reply.json();
        if (!request.signal.aborted) setAvailability({ handle, state: available ? "available" : "taken" });
      } catch {
        if (!request.signal.aborted) setAvailability({ handle, state: "error" });
      }
    }, 420);
    return () => { window.clearTimeout(timer); request.abort(); };
  }, [ready, handle, handleAttempt]);

  useEffect(() => {
    if (!ready) return;
    const request = new AbortController();
    async function load() {
      try {
        const reply = await fetch("/api/onboarding?resource=cities", {
          signal: AbortSignal.any([request.signal, AbortSignal.timeout(8000)]),
        });
        if (!reply.ok) throw new Error();
        const { cities } = await reply.json();
        if (!request.signal.aborted) setCities(cities);
      } catch {
        if (!request.signal.aborted) setCityError(true);
      }
    }
    void load();
    return () => request.abort();
  }, [ready, cityAttempt]);

  useEffect(() => {
    const issue = feedback.issue;
    if (!issue || (issue.field !== "nickname" && issue.field !== "city")) return;
    const frame = requestAnimationFrame(() => {
      const target = issue.field === "nickname" ? 1 : 2;
      if (target === 1 && handle) setAvailability({ handle, state: "taken" });
      setBackward(true);
      previousStep.current = target;
      setStep(target);
      setStepUrl(target, true);
    });
    return () => cancelAnimationFrame(frame);
    // Apply each server response once, leaving subsequent edits available.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feedback]);

  useEffect(() => { title.current?.focus({ preventScroll: true }); }, [step]);

  function navigate(target: Step) {
    setBackward(target < step);
    previousStep.current = target;
    setStep(target);
    setStepUrl(target, false, step);
  }

  function goBack() {
    const target = step === 3 ? 2 : 1;
    if (history.state?.madzoneWizardBack === target) {
      history.back();
      return;
    }
    setBackward(true);
    previousStep.current = target;
    setStep(target);
    setStepUrl(target, true);
  }

  const text = draft.nickname.trim().replace(/^@/, "");
  const lengthOK = text.length >= 3 && text.length <= 24;
  const charactersOK = /^[a-z0-9_]+$/i.test(text);
  const canAdvance = step === 1 ? status === "available" : Boolean(currentCity);
  const canSubmit = status === "available" && Boolean(currentCity)
    && required.every(({ kind, version }) => accepted[kind] === version);
  const checkNote = status === "available" ? "Никнейм свободен" : status === "taken" ? "Этот ник уже занят"
    : status === "error" ? "Не удалось проверить ник" : status === "checking" ? "Проверяем никнейм…" : "Никнейм должен быть свободен";

  return <>
    <div className="entry-top">
      {step === 1 ? <EntryBack href={welcome} label="На главную" />
        : <button className="mz-back" type="button" aria-label="На предыдущий шаг"
          disabled={pending} onClick={goBack}><ArrowLeft aria-hidden="true" /><span>Назад</span></button>}
      {step === 1 && <form className="entry-switch" action={signOut} onSubmit={(event) => {
        if (!window.confirm("Сменить аккаунт? Черновик регистрации в этой вкладке будет удалён.")) {
          event.preventDefault();
          return;
        }
        try { sessionStorage.removeItem(draftKey); } catch {}
        clearOfflineRoomSessions();
      }}><button type="submit" className="entry-text">Сменить аккаунт</button></form>}
    </div>
    <div className="entry-progress" role="progressbar" aria-label="Создание профиля" aria-valuemin={1}
      aria-valuemax={3} aria-valuenow={step} aria-valuetext={`Шаг ${step} из трёх`}>
      {[1, 2, 3].map((segment) => <span key={segment} data-filled={segment <= step} />)}
    </div>
    <form className="entry-step" action={save} aria-busy={pending} onReset={(event) => event.preventDefault()} onSubmit={(event) => {
      if (step < 3 || !canSubmit) event.preventDefault();
      if (step < 3 && canAdvance) navigate(step === 1 ? 2 : 3);
    }}>
      <input type="hidden" name="nickname" value={handle ?? ""} />
      <input type="hidden" name="city" value={draft.city} />
      <input type="hidden" name="display-name" value={draft.name} />
      <div className="entry-step-content entry-enter" data-backward={backward} key={step}>
        {step === 1 && <>
          <h1 ref={title} tabIndex={-1}>Придумай никнейм</h1>
          <p className="entry-lead">Твой уникальный идентификатор в игре и рейтинге.</p>
          <div className="entry-fields">
            <label htmlFor="setup-nickname" className="visually-hidden">Никнейм</label>
            <div className="entry-control">
              <AtSign aria-hidden="true" />
              <input id="setup-nickname" disabled={!ready} className="entry-input" autoComplete="username" autoCapitalize="none"
                spellCheck={false} placeholder="NightShift" maxLength={25} value={draft.nickname}
                onChange={(event) => setDraft({ ...draft, nickname: event.target.value })}
                aria-describedby="nickname-rules" aria-invalid={Boolean(text && (!handle || status === "taken"))} />
              {status === "checking" && <LoaderCircle aria-hidden="true" className="entry-spinner" />}
              {status === "available" && <Check aria-hidden="true" className="entry-accent" />}
            </div>
            <ul className="entry-checks" id="nickname-rules">
              <li data-passed={lengthOK}><Check aria-hidden="true" />От 3 до 24 символов</li>
              <li data-passed={charactersOK}><Check aria-hidden="true" />Латиница, цифры и _</li>
              <li data-passed={status === "available"} data-error={status === "taken" || status === "error"}>
                <Check aria-hidden="true" /><span role="status">{checkNote}</span>
              </li>
            </ul>
            {status === "error" && <button className="entry-text" type="button"
              onClick={() => { setAvailability(undefined); setHandleAttempt(handleAttempt + 1); }}>Повторить проверку</button>}
          </div>
        </>}
        {step === 2 && <>
          <h1 ref={title} tabIndex={-1}>Выбери город</h1>
          <p className="entry-lead">Показываем актуальные игры рядом с тобой.</p>
          <div className="entry-fields">
            <button type="button" ref={cityButton} className="entry-control entry-city-select" aria-haspopup="dialog"
              disabled={!cities} onClick={() => setPicker(true)}>
              <MapPin aria-hidden="true" className="entry-accent" /><span>{currentCity?.name ?? "Выбрать город"}</span><ChevronDown aria-hidden="true" />
            </button>
            {!cities && !cityError && <p className="entry-note" role="status">Загружаем города…</p>}
            {cityError && <><p className="entry-error" role="alert">Не удалось загрузить список городов.</p>
              <button type="button" className="entry-text" onClick={() => { setCityError(false); setCityAttempt(cityAttempt + 1); }}>Повторить загрузку</button>
            </>}
          </div>
          <Image className="entry-city-signal" src="/images/welcome-city-signal.webp" alt="" width={249} height={189} />
        </>}
        {step === 3 && <>
          <h1 ref={title} tabIndex={-1}>Как к тебе обращаться?</h1>
          <p className="entry-lead">Можно указать имя. Его увидят участники твоей команды.</p>
          <div className="entry-fields">
            <label htmlFor="setup-name" className="visually-hidden">Имя (необязательно)</label>
            <div className="entry-control">
              <User aria-hidden="true" /><input className="entry-input" id="setup-name" autoComplete="given-name"
                maxLength={40} placeholder="Имя (необязательно)" value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                aria-invalid={feedback.issue?.field === "name" || undefined} />
            </div>
          </div>
          {required.length > 0 && <div className="entry-acceptances">
            {required.map(({ kind, version }) => <div key={kind}>
              <input type="checkbox" id={`accept-${kind}`} name={`accept-${kind}`} value={version}
                checked={accepted[kind] === version}
                onChange={(event) => setAccepted({ ...accepted, [kind]: event.target.checked ? version : "" })} />
              <div><label htmlFor={`accept-${kind}`}>{kind === "rules" ? "Принимаю правила сообщества" : "Даю согласие на обработку персональных данных"}</label>
                <Link href={`/legal/${kind}`} target="_blank" rel="noopener">Открыть документ</Link></div>
            </div>)}
          </div>}
          {feedback.issue && !["city", "nickname"].includes(feedback.issue.field) && <p className="entry-error" role="alert">{feedback.issue.message}</p>}
          {status === "taken" && <button className="entry-text" type="button" onClick={() => navigate(1)}>Никнейм занят. Изменить</button>}
          {status === "error" && <button className="entry-text" type="button" onClick={() => navigate(1)}>Повторить проверку никнейма</button>}
          {cityError && <button className="entry-text" type="button" onClick={() => navigate(2)}>Повторить загрузку городов</button>}
        </>}
      </div>
      <div className="entry-dock">
        <button type="submit" className="entry-action entry-primary" disabled={pending || !ready || (step === 3 ? !canSubmit : !canAdvance)}>
          {pending ? "Сохраняем…" : step === 3 ? "Создать профиль" : "Далее"}<ArrowRight aria-hidden="true" />
        </button>
      </div>
    </form>
    {picker && cities && <CityPicker cities={cities} selected={draft.city}
      onPick={(city) => setDraft({ ...draft, city })}
      onClose={() => {
        setPicker(false);
        requestAnimationFrame(() => cityButton.current?.focus({ preventScroll: true }));
      }} />}
  </>;
}
