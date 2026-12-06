"use client";

import Image from "next/image";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, AtSign, Camera, ChevronDown, MapPin } from "lucide-react";
import { avatarUrl, defaultPortrait, type PlayerCardData } from "@/lib/player-card";
import { normalizeHandle, type PlayerCity } from "@/lib/player-identity";
import { CityPicker } from "../setup/city-picker";
import { savePlayerCard, type EditFeedback } from "./actions";

type Crop = { url: string; width: number; height: number };
type Point = { x: number; y: number };

function loadedPicture(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new window.Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = url;
  });
}

async function cropPicture(picture: Crop, scale: number, position: Point) {
  const source = await loadedPicture(picture.url);
  const side = Math.min(source.naturalWidth, source.naturalHeight) / scale;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 320;
  const context = canvas.getContext("2d");
  if (!context) throw new Error();
  context.drawImage(source, (source.naturalWidth - side) * position.x, (source.naturalHeight - side) * position.y,
    side, side, 0, 0, 320, 320);
  return await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error()), "image/webp", .9));
}

export function PlayerCardEditor({ card, cities, homeCity }: { card: PlayerCardData; cities: PlayerCity[]; homeCity: string }) {
  const [nickname, setNickname] = useState(card.nickname);
  const [name, setName] = useState(card.name ?? "");
  const [showName, setShowName] = useState(Boolean(card.showName));
  const [city, setCity] = useState(homeCity);
  const [picker, setPicker] = useState(false);
  const [picture, setPicture] = useState<Crop | null>(null);
  const [removed, setRemoved] = useState(false);
  const [scale, setScale] = useState(1);
  const [position, setPosition] = useState<Point>({ x: .5, y: .5 });
  const [photoError, setPhotoError] = useState("");
  const [lookup, setLookup] = useState<{ handle: string; state: "available" | "taken" | "error" }>();
  const [retry, setRetry] = useState(0);
  const cityButton = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ start: Point; focus: Point } | null>(null);
  const handle = normalizeHandle(nickname);
  const changing = handle !== card.nickname;
  const status = !handle ? "invalid" : !changing ? "same" : lookup?.handle === handle ? lookup.state : "waiting";
  const currentCity = cities.find((option) => option.slug === city);
  const dirty = Boolean(changing || name.trim() !== (card.name ?? "") || city !== homeCity || showName !== Boolean(card.showName) || picture || removed);
  const photoUrl = picture?.url ?? (removed ? defaultPortrait : avatarUrl(card));

  const [feedback, action, pending] = useActionState(async (previous: EditFeedback, form: FormData): Promise<EditFeedback> => {
    if (picture) {
      try { form.set("photo", await cropPicture(picture, scale, position), "avatar.webp"); }
      catch { return { field: "avatar", error: "Не удалось обрезать фото. Выбери другое изображение." }; }
    }
    try { return await savePlayerCard(previous, form); }
    catch { return { error: "Связь пропала. Изменения остались на экране." }; }
  }, {});

  useEffect(() => {
    if (!picture) return;
    return () => URL.revokeObjectURL(picture.url);
  }, [picture]);

  useEffect(() => {
    if (!dirty || pending) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, pending]);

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
    }, 420);
    return () => { window.clearTimeout(timer); request.abort(); };
  }, [handle, changing, retry]);

  async function choosePhoto(file: File | undefined) {
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) { setPhotoError("Выбери изображение до 8 МБ."); return; }
    setPhotoError("");
    const url = URL.createObjectURL(file);
    try {
      const image = await loadedPicture(url);
      setPicture({ url, width: image.naturalWidth, height: image.naturalHeight });
      setRemoved(false);
      setScale(1);
      setPosition({ x: .5, y: .5 });
    } catch {
      URL.revokeObjectURL(url);
      setPhotoError("Не удалось открыть фото. Попробуй JPEG, PNG или WebP.");
    }
  }

  const tell = {
    invalid: "3–24 латинские буквы, цифры и _",
    same: "", available: "Никнейм свободен", taken: "Этот ник уже занят",
    error: "Не удалось проверить ник", waiting: "Проверяем никнейм…",
  }[status];
  const ratio = picture ? picture.width / picture.height : 1;
  const wide = Math.max(ratio, 1) * scale;
  const tall = Math.max(1 / ratio, 1) * scale;

  return <>
    <header className="dossier-top">
      <Link href="/account" className="profile-icon" aria-label="Назад" onClick={(event) => {
        if (dirty && !window.confirm("Выйти из редактирования? Несохранённые изменения пропадут.")) event.preventDefault();
      }}><ArrowLeft /></Link>
      <h1>Редактировать профиль</h1>
    </header>
    <form action={action} aria-busy={pending} className="dossier-editor" onReset={(event) => event.preventDefault()}>
      <div className="dossier-editor-photo">
        <div className="dossier-crop" data-active={Boolean(picture)} tabIndex={picture ? 0 : undefined}
          aria-label={picture ? "Кадрирование фото, положение меняется стрелками" : undefined}
          onKeyDown={(event) => {
            if (!picture || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
            event.preventDefault();
            const dx = event.key === "ArrowLeft" ? .05 : event.key === "ArrowRight" ? -.05 : 0;
            const dy = event.key === "ArrowUp" ? .05 : event.key === "ArrowDown" ? -.05 : 0;
            const clamp = (value: number) => Math.min(1, Math.max(0, value));
            setPosition((previous) => ({ x: wide > 1 ? clamp(previous.x + dx) : .5, y: tall > 1 ? clamp(previous.y + dy) : .5 }));
          }}
          onPointerDown={(event) => {
            if (!picture) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = { start: { x: event.clientX, y: event.clientY }, focus: position };
          }}
          onPointerMove={(event) => {
            if (!drag.current) return;
            const edge = event.currentTarget.clientWidth;
            const clamp = (x: number) => Math.min(1, Math.max(0, x));
            const { start, focus } = drag.current;
            setPosition({
              x: wide > 1 ? clamp(focus.x - (event.clientX - start.x) / (edge * (wide - 1))) : .5,
              y: tall > 1 ? clamp(focus.y - (event.clientY - start.y) / (edge * (tall - 1))) : .5,
            });
          }} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
          <Image unoptimized draggable={false} src={photoUrl} width={160} height={160} alt="Предпросмотр фото"
            style={picture ? { width: `${100 * wide}%`, height: `${100 * tall}%`,
              left: `${-100 * (wide - 1) * position.x}%`, top: `${-100 * (tall - 1) * position.y}%` } : undefined} />
        </div>
        <div className="dossier-photo-options">
          <label className="button secondary dossier-photo-label">
            <Camera aria-hidden="true" />{card.avatarVersion || picture ? "Заменить фото" : "Выбрать фото"}
            <input className="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp,image/avif"
              onChange={(event) => { void choosePhoto(event.target.files?.[0]); event.target.value = ""; }} />
          </label>
          {(picture || (card.avatarVersion && !removed)) && <button className="text-button" type="button" onClick={() => {
            setPicture(null); setRemoved(Boolean(card.avatarVersion)); setPhotoError("");
          }}>Убрать фото</button>}
        </div>
      </div>
      {picture && <label className="dossier-zoom">Приближение
        <input type="range" min="1" max="3" step=".05" value={scale} onChange={(event) => setScale(Number(event.target.value))} />
      </label>}
      {photoError && <p className="form-note error" role="alert">{photoError}</p>}
      <input type="hidden" name="avatar-mode" value={picture ? "replace" : removed ? "remove" : "keep"} />
      <input type="hidden" name="city" value={city} />
      <div className="identity-field">
        <label htmlFor="edit-nickname">Никнейм</label>
        <label className="entry-control dossier-control" htmlFor="edit-nickname"><AtSign aria-hidden="true" />
          <input className="entry-input" id="edit-nickname" name="nickname" autoComplete="username" spellCheck={false}
            autoCapitalize="none" maxLength={25} aria-describedby={tell ? "edit-nick-status" : undefined} value={nickname}
            onChange={(event) => { setNickname(event.target.value); setLookup(undefined); }} />
        </label>
        {tell && <p className={`form-note ${status === "taken" || status === "error" ? "error" : ""}`} id="edit-nick-status" role="status">{tell}</p>}
        {status === "error" && <button className="text-button" type="button"
          onClick={() => { setLookup(undefined); setRetry(retry + 1); }}>Повторить проверку</button>}
      </div>
      <div className="identity-field">
        <label htmlFor="edit-name">Имя <span>по желанию</span></label>
        <input className="entry-input" id="edit-name" name="display-name" autoComplete="given-name" maxLength={40}
          value={name} onChange={(event) => setName(event.target.value)} />
        <label className="dossier-option"><input name="show-name" type="checkbox" checked={showName}
          onChange={(event) => setShowName(event.target.checked)} />Показывать имя в карточке игрока</label>
      </div>
      <div className="identity-field">
        <label htmlFor="edit-city">Город</label>
        <button ref={cityButton} id="edit-city" type="button" className="entry-control entry-city-select dossier-control"
          aria-haspopup="dialog" onClick={() => setPicker(true)}><MapPin aria-hidden="true" />
          <span>{currentCity?.name ?? "Выбрать город"}</span><ChevronDown aria-hidden="true" />
        </button>
      </div>
      {feedback.error && <p className="form-note error" role="alert">{feedback.error}</p>}
      <button className="button primary dossier-save" disabled={!dirty || pending || !currentCity || !["same", "available"].includes(status)}>
        {pending ? "Сохраняем…" : "Сохранить изменения"}<ArrowRight aria-hidden="true" />
      </button>
    </form>
    {picker && <CityPicker cities={cities} selected={city} onPick={setCity}
      onClose={() => { setPicker(false); requestAnimationFrame(() => cityButton.current?.focus()); }} />}
  </>;
}
