"use client";

import Image from "next/image";
import { ProfileLeaveGuard } from "../profile-leave-guard";
import ui from "../look.module.css";
import { unstable_rethrow } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import { ChevronRight, MapPin } from "lucide-react";
import { PlayerDialog } from "@/components/player-dialog";
import { avatarUrl, defaultPortrait, type PlayerCardData } from "@/lib/player-card";
import { normalizeHandle, type PlayerCity } from "@/lib/player-identity";
import { CityPicker } from "../setup/city-picker";
import { savePlayerCard, type EditFeedback } from "./actions";
import { AvatarCrop, centered, cropPicture, previewStyle, type Picture } from "./avatar-crop";

type SubmittedFeedback = EditFeedback & { submittedHandle?: string | null };

function loadedPicture(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new window.Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = url;
  });
}

export function PlayerCardEditor({ card, cities, homeCity }: { card: PlayerCardData; cities: PlayerCity[]; homeCity: string }) {
  const [nickname, setNickname] = useState(card.nickname);
  const [name, setName] = useState(card.name ?? "");
  const [showName, setShowName] = useState(Boolean(card.showName));
  const [city, setCity] = useState(homeCity);
  const [picker, setPicker] = useState(false);
  const [picture, setPicture] = useState<Picture | null>(null);
  const [draft, setDraft] = useState<Picture | null>(null);
  const uploads = useRef({ token: 0, urls: new Set<string>() });
  const [removed, setRemoved] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [lookup, setLookup] = useState<{ handle: string; state: "available" | "taken" | "error" }>();
  const [retry, setRetry] = useState(0);
  const cityButton = useRef<HTMLButtonElement>(null);
  const photoSheet = useRef<HTMLDialogElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const handle = normalizeHandle(nickname);
  const changing = handle !== card.nickname;
  const status = !handle ? "invalid" : !changing ? "same" : lookup?.handle === handle ? lookup.state : "waiting";
  const currentCity = cities.find((option) => option.slug === city);
  const dirty = Boolean(changing || name.trim() !== (card.name ?? "") || city !== homeCity || showName !== Boolean(card.showName) || picture || removed);
  const photoUrl = picture?.url ?? (removed ? defaultPortrait : avatarUrl(card));

  const [feedback, action, pending] = useActionState(async (previous: SubmittedFeedback, form: FormData): Promise<SubmittedFeedback> => {
    if (picture) {
      try { form.set("photo", await cropPicture(picture), "avatar.webp"); }
      catch { return { field: "avatar", error: "Не удалось обрезать фото. Выбери другое изображение." }; }
    }
    try { return { ...await savePlayerCard(previous, form), submittedHandle: normalizeHandle(form.get("nickname")) }; }
    catch (error) { unstable_rethrow(error); return { error: "Связь пропала. Изменения остались на экране." }; }
  }, {});

  const sourceUrl = draft?.url !== picture?.url ? draft?.url : undefined;
  const acceptedUrl = picture?.url;
  useEffect(() => {
    const active = uploads.current.urls;
    for (const url of active) {
      if (url !== acceptedUrl && url !== sourceUrl) {
        URL.revokeObjectURL(url);
        active.delete(url);
      }
    }
  }, [acceptedUrl, sourceUrl]);
  useEffect(() => {
    const state = uploads.current;
    return () => {
      state.token++;
      state.urls.forEach(url => URL.revokeObjectURL(url));
      state.urls.clear();
    };
  }, []);

  useEffect(() => {
    if (!handle || !changing) return;
    const request = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const reply = await fetch(`/api/onboarding?${new URLSearchParams({ handle })}`, { signal: request.signal });
        if (!reply.ok) throw new Error();
        const { available } = await reply.json();
        if (!request.signal.aborted) setLookup({ handle, state: available ? "available" : "taken" });
      } catch {
        if (!request.signal.aborted) setLookup({ handle, state: "error" });
      }
    }, 300);
    return () => { window.clearTimeout(timer); request.abort(); };
  }, [handle, changing, retry]);

  async function choosePhoto(file?: File) {
    const token = ++uploads.current.token;
    if (file && file.size > 8 * 1024 * 1024) { setPhotoError("Выбери изображение до 8 МБ."); return; }
    setPhotoError("");
    if (!file && picture) { setDraft(picture); return; }
    const url = file ? URL.createObjectURL(file) : avatarUrl(card);
    try {
      const image = await loadedPicture(url);
      if (uploads.current.token !== token) { if (file) URL.revokeObjectURL(url); return; }
      if (!image.naturalWidth || !image.naturalHeight) throw new Error();
      if (file) uploads.current.urls.add(url);
      setDraft({ url, width: image.naturalWidth, height: image.naturalHeight, frame: centered });
    } catch {
      if (file) URL.revokeObjectURL(url);
      if (uploads.current.token === token) setPhotoError("Не удалось открыть фото. Попробуй JPEG, PNG или WebP.");
    }
  }

  const fieldError = feedback.field === "nickname" && feedback.submittedHandle === handle ? feedback.error : undefined;
  const tell = fieldError ?? {
    invalid: "3–24 латинские буквы, цифры и _",
    same: "", available: "Никнейм свободен", taken: "Этот ник уже занят. Выбери другой.",
    error: "Не удалось проверить ник", waiting: "Проверяем никнейм…",
  }[status];
  const nickError = Boolean(fieldError) || status === "taken" || status === "error" || status === "invalid";

  return <div className={ui.personal}>
    <form action={action} aria-busy={pending} className="player-panel player-form" onReset={(event) => event.preventDefault()}>
      <div className="dossier-editor-photo">
        <button className="dossier-crop" type="button" aria-label="Открыть меню фото"
          aria-haspopup="dialog" disabled={pending} onClick={() => photoSheet.current?.showModal()}>
          <Image unoptimized draggable={false} src={photoUrl} width={160} height={160} alt="Предпросмотр фото"
            style={picture ? previewStyle(picture) : undefined} />
        </button>
        <button disabled={pending} className="player-button player-button-secondary" type="button" aria-haspopup="dialog"
          onClick={() => photoSheet.current?.showModal()}>Изменить фото</button>
        <input ref={photoInput} hidden type="file" accept="image/jpeg,image/png,image/webp,image/avif"
          onChange={(event) => {
            if (event.target.files?.[0]) {
              photoSheet.current?.close();
              void choosePhoto(event.target.files[0]);
            }
            event.target.value = "";
          }} />
      </div>
      {photoError && <p className="form-note error" role="alert">{photoError}</p>}
      <input type="hidden" name="avatar-mode" value={picture ? "replace" : removed ? "remove" : "keep"} />
      <input type="hidden" name="city" value={city} />
      <div className="identity-field">
        <label htmlFor="edit-nickname">Игровой ник</label>
        <input className="entry-input" id="edit-nickname" name="nickname" autoComplete="username" spellCheck={false}
          autoCapitalize="none" maxLength={25} aria-invalid={nickError}
          aria-describedby={tell ? "edit-nick-status" : undefined} value={nickname}
          onChange={(event) => { setNickname(event.target.value); setLookup(undefined); }} />
        {tell && <p className={`form-note ${nickError ? "error" : ""}`} id="edit-nick-status" role="status">{tell}</p>}
        {changing && !nickError && <p className="form-note">После сохранения тебя можно найти по новому нику.</p>}
        {status === "error" && <button className="text-button" type="button"
          onClick={() => { setLookup(undefined); setRetry(retry + 1); }}>Повторить проверку</button>}
      </div>
      <div className="identity-field">
        <label htmlFor="edit-name">Имя (необязательно)</label>
        <input className="entry-input" id="edit-name" name="display-name" autoComplete="given-name" maxLength={40}
          value={name} onChange={(event) => setName(event.target.value)} />
        <label className="dossier-option"><input name="show-name" type="checkbox" checked={showName}
          onChange={(event) => setShowName(event.target.checked)} />Показывать имя в карточке игрока</label>
      </div>
      <button ref={cityButton} id="edit-city" type="button" className="player-row" aria-haspopup="dialog" onClick={() => setPicker(true)}>
        <span className="player-row-icon"><MapPin aria-hidden="true" /></span>
        <span className="player-row-text"><strong>Город</strong><small>{currentCity?.name ?? "Выбрать город"}</small></span>
        <span className="player-row-end"><ChevronRight aria-hidden="true" /></span>
      </button>
      {feedback.error && feedback.field !== "nickname" && <p className="form-note error" role="alert">{feedback.error}</p>}
      <button className="player-button player-button-primary player-button-wide" disabled={!dirty || pending || !currentCity || nickError || status === "waiting"}>
        {pending ? "Сохраняем…" : "Сохранить изменения"}
      </button>
    </form>
    {draft && <AvatarCrop source={draft} cancel={() => setDraft(null)} accept={value => {
      setPicture(value); setRemoved(false); setDraft(null); setPhotoError("");
    }} />}
    <PlayerDialog title="Фотография" dialog={photoSheet}>
      <button type="button" className="player-button player-button-primary player-button-wide"
        onClick={() => photoInput.current?.click()}>Выбрать фото</button>
      {(picture || (card.avatarVersion && !removed)) && <button type="button"
        className="player-button player-button-secondary player-button-wide"
        onClick={() => { photoSheet.current?.close(); void choosePhoto(); }}>Изменить кадр</button>}
      {(picture || (card.avatarVersion && !removed)) && <button type="button" className="player-button player-button-danger player-button-wide"
        onClick={() => {
          uploads.current.token++; setPicture(null); setRemoved(Boolean(card.avatarVersion)); setPhotoError("");
          photoSheet.current?.close();
        }}>Удалить фото</button>}
    </PlayerDialog>
    <ProfileLeaveGuard dirty={dirty} pending={pending} />
    {picker && <CityPicker cities={cities} selected={city} onPick={setCity} design="player"
      onClose={() => { setPicker(false); requestAnimationFrame(() => cityButton.current?.focus()); }} />}
  </div>;
}
