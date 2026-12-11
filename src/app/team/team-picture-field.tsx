"use client";

import Image from "next/image";
import { ImagePlus, Shield, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import styles from "./team.module.css";

const pictureTypes = ["image/jpeg", "image/png", "image/webp"];

export function TeamPictureField({ picture, initials, busy }: { picture?: string; initials?: string; busy: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<{ fileName: string; url: string }>();
  const [removed, setRemoved] = useState(false);
  const [error, setError] = useState("");

  const objectUrl = picked?.url;
  useEffect(() => () => { if (objectUrl) URL.revokeObjectURL(objectUrl); }, [objectUrl]);
  const preview = picked?.url ?? (removed ? undefined : picture);

  return <div className={styles.emblem}>
    <span className={styles.emblemMark}>
      {preview ? <Image src={preview} alt="Эмблема экипажа" width={76} height={76} unoptimized />
        : initials ? <span aria-hidden="true">{initials}</span> : <Shield aria-hidden="true" />}
    </span>
    <div className={styles.emblemBody}>
      <strong>Эмблема</strong>
      <small>JPG, PNG или WebP до 800 КБ</small>
      <input ref={input} hidden type="file" name="team-picture" accept={pictureTypes.join(",")}
        onChange={event => {
          const file = event.target.files?.[0];
          setError("");
          if (!file) return;
          if (file.size > 800_000 || !pictureTypes.includes(file.type)) {
            event.currentTarget.value = "";
            setPicked(undefined);
            setError("Выбери JPG, PNG или WebP до 800 КБ.");
            return;
          }
          setRemoved(false);
          setPicked({ fileName: file.name, url: URL.createObjectURL(file) });
        }} />
      {removed && <input type="hidden" name="remove-picture" value="on" />}
      <div className={styles.emblemActions}>
        <button type="button" className="button secondary" disabled={busy} onClick={() => input.current?.click()}>
          <ImagePlus aria-hidden="true" />{preview ? "Заменить" : "Выбрать файл"}
        </button>
        {preview && <button type="button" className={styles.removeEmblem} disabled={busy}
          aria-label={picked ? "Сбросить выбранный файл" : "Убрать эмблему"} onClick={() => {
            if (input.current) input.current.value = "";
            if (picked) setPicked(undefined);
            else setRemoved(true);
            setError("");
          }}><X aria-hidden="true" /></button>}
        {removed && <button type="button" className="button secondary" disabled={busy}
          onClick={() => setRemoved(false)}>Вернуть</button>}
      </div>
      {picked && <small className={styles.fileName}>{picked.fileName}</small>}
      {error && <p className="form-note error" role="alert">{error}</p>}
    </div>
  </div>;
}
