"use client";

import { AlertTriangle, Headphones, ImageIcon, MoreHorizontal, Plus, Video } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Upload } from "tus-js-client";
import { GameMediaPlayer } from "@/components/game-media-player";
import type { BuilderMediaAsset } from "@/lib/game-builder";
import { draftMediaUrl, fileMediaMime, gameMediaAccept, gameMediaBucket, gameMediaLimit,
  type GameMedia, type GameMediaMime, type GameMediaSlot } from "@/lib/game-media";

const chunkSize = 6 * 1024 * 1024;
const mediaLabels = { task: "Вложение к заданию", riddle: "Вложение к загадке", hint: "Вложение к подсказке", intro: "Вложение к вступлению" };

type UploadJob = { id: string; file: File; mime: GameMediaMime; attempted?: boolean; uploaded?: boolean };
type Ticket = { media?: GameMedia; uploaded?: boolean; endpoint?: string; token?: string; path?: string; url?: string };

const responses: Record<string, string> = {
  invalid_file: "Файл не соответствует выбранному формату. Выбери другой файл.",
  forbidden: "Нет доступа к загрузке для этого черновика.",
  invalid_origin: "Адрес страницы не прошёл проверку. Открой конструктор на основном или резервном сайте и повтори загрузку.",
  locked: "Маршрут уже зафиксирован.",
  sign_in: "Войди снова, чтобы загрузить файл.",
};

async function mediaRequest(url: string, data: object, signal: AbortSignal): Promise<Ticket> {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data), signal });
  const reply = await response.json();
  if (!response.ok) throw new Error(reply.error ?? "unavailable");
  return reply;
}

export function BuilderMedia({ draft, stage, slot, asset, readOnly, change, setBusy, setFailed, jobKey, channelLabel }: {
  channelLabel?: string;
  draft: string; stage: string; slot: GameMediaSlot; asset?: BuilderMediaAsset; readOnly: boolean; jobKey?: string;
  change: (slot: GameMediaSlot, value?: BuilderMediaAsset) => void; setBusy: (key: string, active: boolean) => void;
  setFailed: (key: string, active: boolean) => void;
}) {
  const label = channelLabel ?? mediaLabels[slot];
  const input = useRef<HTMLInputElement>(null);
  const upload = useRef<Upload | null>(null);
  const controller = useRef<AbortController | null>(null);
  const pending = useRef<UploadJob | null>(null);
  const [active, setActive] = useState(false);
  const [progress, setProgress] = useState<number>();
  const [error, setError] = useState("");
  const [canRetry, setCanRetry] = useState(false);
  const [opened, setOpened] = useState(false);
  const [menu, setMenu] = useState(false);
  const [pickedName, setPickedName] = useState("");
  const key = jobKey ?? `${stage}/${slot}`;
  const title = channelLabel ?? (slot === "task" ? "Вложения" : label);
  const type = asset?.mime.split("/")[0];
  const MediaIcon = type === "audio" ? Headphones : type === "video" ? Video : ImageIcon;
  const typeName = type === "audio" ? "Аудио" : type === "video" ? "Видео" : type === "application" ? "PDF" : "Изображение";

  useEffect(() => () => {
    controller.current?.abort();
    void upload.current?.abort().catch(() => {});
    if (controller.current) setBusy(key, false);
    setFailed(key, false);
  }, [setBusy, setFailed, key]);

  function reportError(message: string) {
    setError(message);
    setFailed(key, Boolean(message));
  }

  function cancel() {
    controller.current?.abort();
    void upload.current?.abort().catch(() => {});
    controller.current = null;
    upload.current = null;
    pending.current = null;
    setPickedName("");
    setBusy(key, false);
    setActive(false);
    reportError("");
    setCanRetry(false);
  }

  async function send(job: UploadJob) {
    const url = `/api/operations/builder/${draft}/media`;
    const abort = new AbortController();
    controller.current = abort;
    setActive(true);
    setBusy(key, true);
    setProgress(undefined);
    reportError("");
    setCanRetry(false);
    try {
      let existing: GameMedia | undefined;
      if (!job.uploaded) {
        const ticket = await mediaRequest(url, { action: "prepare", id: job.id, stage, slot: channelLabel ? "channel" : slot, mime: job.mime,
          bytes: job.file.size, resume: job.attempted === true }, abort.signal);
        job.attempted = true;
        existing = ticket.media;
        if (!existing && !ticket.uploaded) {
          if (job.file.size <= chunkSize && ticket.url) {
            const response = await fetch(ticket.url, { method: "PUT", signal: abort.signal,
              headers: { "Content-Type": job.mime, "Cache-Control": "max-age=0", "x-upsert": "false" }, body: job.file });
            if (!response.ok) throw new Error("upload");
          } else {
            const { Upload } = await import("tus-js-client");
            abort.signal.throwIfAborted();
            await new Promise<void>((resolve, reject) => {
              const transfer = new Upload(job.file, {
                endpoint: ticket.endpoint,
                headers: { "x-signature": ticket.token ?? "", "x-upsert": "false" },
                metadata: { bucketName: gameMediaBucket, objectName: ticket.path ?? "", contentType: job.mime, cacheControl: "0" },
                fingerprint: async () => `madzone-media:${job.id}`,
                chunkSize,
                retryDelays: [0, 1000, 3000, 5000],
                removeFingerprintOnSuccess: true,
                onProgress: (sent, total) => setProgress(sent / total),
                onError: reject,
                onSuccess: () => resolve(),
              });
              upload.current = transfer;
              transfer.findPreviousUploads().then(previous => {
                abort.signal.throwIfAborted();
                if (previous[0]) transfer.resumeFromPreviousUpload(previous[0]);
                transfer.start();
              }).catch(reject);
              abort.signal.addEventListener("abort", () => reject(abort.signal.reason), { once: true });
            });
          }
        }
        job.uploaded = true;
      }
      const ready = existing ?? (await mediaRequest(url, { action: "finish", id: job.id }, abort.signal)).media;
      if (!ready) throw new Error("unavailable");
      pending.current = null;
      setOpened(false);
      change(slot, { ...ready, name: job.file.name.slice(0, 180) });
    } catch (reason) {
      if (abort.signal.aborted) return;
      const code = reason instanceof Error ? reason.message : "";
      reportError(responses[code] ?? "Загрузка прервалась. Проверь связь и повтори.");
      setCanRetry(!Object.hasOwn(responses, code));
    } finally {
      if (controller.current === abort) {
        upload.current = null;
        controller.current = null;
        setBusy(key, false);
        setActive(false);
      }
    }
  }

  return <section className="builder-media" aria-label={label}>
    <div className="builder-section-row">
      <h3>{title}</h3>
      {!readOnly && !asset && <button type="button" className="builder-text" disabled={active}
        onClick={() => input.current?.click()}><Plus size={16} aria-hidden="true" />Добавить</button>}
    </div>
    {!readOnly && !asset && !active && !error && <p className="builder-muted">
      {channelLabel && "PDF, "}JPEG, PNG, WebP, AVIF до 10 МиБ · MP3, M4A до 25 МиБ · MP4, WebM до 45 МиБ
    </p>}
    {!readOnly && (
      <input ref={input} type="file" hidden accept={channelLabel ? gameMediaAccept + ",.pdf" : gameMediaAccept}
        aria-label={label} onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (!file) return;
          setPickedName(file.name);
          setMenu(false);
          pending.current = null;
          const mime = fileMediaMime(file);
          setCanRetry(false);
          if (!mime || !file.size || (!channelLabel && mime === "application/pdf")) {
            reportError(channelLabel ? "Выбери PDF, изображение, аудио или видео." : "Выбери изображение, MP3, M4A, MP4 или WebM."); return;
          }
          if (file.size > gameMediaLimit(mime)) {
            reportError(`Максимальный размер файла — ${gameMediaLimit(mime) / (1024 * 1024)} МБ.`);
            return;
          }
          const job = { id: crypto.randomUUID(), file, mime };
          pending.current = job;
          void send(job);
        }} />
    )}
    {asset && <div className="builder-file">
      {type === "image" ?
        // The private thumbnail is served after a cookie-authenticated request.
        // eslint-disable-next-line @next/next/no-img-element
        <img className="builder-file-thumb" src={draftMediaUrl(draft, asset.id)} alt="" loading="lazy" />
        : <MediaIcon size={20} aria-hidden="true" />}
      <button className="builder-file-open" type="button" aria-expanded={opened} onClick={() => setOpened(!opened)}>
        <strong>{asset.name || typeName}</strong>
        <small>{asset.name && `${typeName} · `}{new Intl.NumberFormat("ru", { style: "unit", unit: "kilobyte", maximumFractionDigits: 1 }).format(asset.bytes / 1024)}</small>
      </button>
      {!readOnly && <button type="button" className="builder-icon" aria-expanded={menu} aria-label={`Действия · ${label}`}
        onClick={() => setMenu(!menu)}><MoreHorizontal aria-hidden="true" /></button>}
      {menu && <div className="builder-file-actions">
        <button type="button" className="builder-text" onClick={() => { setOpened(true); setMenu(false); }}>Открыть</button>
        <button type="button" className="builder-text" disabled={active} onClick={() => input.current?.click()}>Заменить</button>
        <button type="button" className="builder-text" disabled={active} onClick={() => {
          change(slot, undefined); setMenu(false); setOpened(false); cancel();
        }}>Удалить</button>
      </div>}
    </div>}
    {opened && asset && <GameMediaPlayer key={asset.id} asset={asset} url={draftMediaUrl(draft, asset.id)} label={label} />}
    {active && <div className="builder-file" role="status">
      <span className="builder-file-open"><strong>{pickedName}</strong><small>Загружаем файл…</small>
        <progress aria-label={label} value={progress} max={1} /></span>
      <button type="button" className="builder-text" onClick={cancel}>Отменить</button>
    </div>}
    {error && <>
      <div className="builder-file">
        <AlertTriangle size={20} aria-hidden="true" />
        <span className="builder-file-open"><strong>{pickedName || label}</strong><small className="builder-code-error">Не удалось загрузить</small></span>
        {canRetry && <button type="button" className="builder-text" onClick={() => {
          if (pending.current) void send(pending.current);
        }}>Повторить</button>}
        <button type="button" className="builder-text" onClick={cancel}>Убрать</button>
      </div>
      <p className="builder-media-alert" role="alert"><AlertTriangle size={17} aria-hidden="true" />{error}</p>
    </>}
    {asset && !opened && !error && !active &&
      <p className="builder-muted">Вложение открывается по нажатию. Автовоспроизведение выключено.</p>}
  </section>;
}
