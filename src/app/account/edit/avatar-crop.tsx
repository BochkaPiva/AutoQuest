"use client";

import Image from "next/image";
import { Minus, Plus, RotateCcw, X } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import ui from "./avatar-crop.module.css";

type Point = { x: number; y: number };
type Frame = Point & { scale: number };
export type Picture = { url: string; width: number; height: number; frame: Frame };
export const centered: Frame = { scale: 1, x: 0, y: 0 };
const origin = { x: 0, y: 0 };

// One unit equals the diameter of the visible portrait, independent of screen size.
function geometry(picture: Picture, frame: Frame) {
  const size = Math.min(picture.width, picture.height) / frame.scale;
  return { size, w: picture.width / size, h: picture.height / size };
}

export function previewStyle(picture: Picture) {
  const { w, h } = geometry(picture, picture.frame);
  return { width: w * 100 + "%", height: h * 100 + "%",
    left: (picture.frame.x + (1 - w) / 2) * 100 + "%", top: (picture.frame.y + (1 - h) / 2) * 100 + "%" };
}

export async function cropPicture(picture: Picture) {
  const image = new window.Image();
  image.src = picture.url;
  await image.decode();
  const { size } = geometry(picture, picture.frame);
  const x = (picture.width - size) / 2 - picture.frame.x * size;
  const y = (picture.height - size) / 2 - picture.frame.y * size;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 320;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error();
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, x, y, size, size, 0, 0, 320, 320);
  const encode = (type: string) => new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, .91));
  const result = await encode("image/webp");
  if (result && result.size <= 256000) return result;
  const jpeg = await encode("image/jpeg");
  if (!jpeg) throw new Error();
  return jpeg;
}

function grip(points: Map<number, Point>) {
  const [a, b] = points.values();
  return b ? { x: (a.x+b.x)/2, y: (a.y+b.y)/2, distance: Math.hypot(a.x-b.x, a.y-b.y) } :
    { ...a, distance: 0 };
}

export function AvatarCrop({ source, cancel, accept }: {
  source: Picture; cancel: () => void; accept: (picture: Picture) => void;
}) {
  const [frame,setFrame] = useState(source.frame);
  const sheet = useRef<HTMLDialogElement>(null);
  const mask = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, Point>());

  useEffect(() => {
    const dialog = sheet.current!;
    dialog.showModal();
    mask.current?.focus({ preventScroll: true });
    return () => dialog.close();
  }, []);

  useEffect(() => {
    const area = mask.current!;
    function wheel(event: WheelEvent) {
      event.preventDefault();
      const p = locate(event, area);
      const delta = event.deltaY * (event.deltaMode ? 16 : 1);
      const ratio = Math.exp(Math.max(-.35, Math.min(.35, -delta * .002)));
      setFrame(old => constrain(source, old, p, p, ratio));
    }
    area.addEventListener("wheel", wheel, { passive: false });
    return () => area.removeEventListener("wheel", wheel);
  }, [source]);

  function zoom(ratio: number) {
    setFrame(old => constrain(source, old, origin, origin, ratio));
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const held = pointers.current;
    if (!held.has(e.pointerId)) return;
    const start = grip(held);
    held.set(e.pointerId, locate(e, e.currentTarget));
    const end = grip(held);
    const ratio = start.distance && end.distance ? end.distance / start.distance : 1;
    setFrame(old => constrain(source, old, start, end, ratio));
  }
  function end(e: PointerEvent<HTMLDivElement>) {
    pointers.current.delete(e.pointerId);
    if (!pointers.current.size) delete e.currentTarget.dataset.moving;
  }
  const percent = Math.round(frame.scale * 100);

  return <dialog ref={sheet} className={ui.sheet} aria-labelledby="crop-title"
    onCancel={e => { e.preventDefault(); cancel(); }}
    onClick={e => { if (e.target === e.currentTarget) cancel(); }}>
    <div className={ui.body}>
      <header>
        <button type="button" aria-label="Отменить кадрирование" onClick={cancel}><X /></button>
        <h2 id="crop-title">Фото профиля</h2>
        <button type="button" aria-label="Сбросить кадр" onClick={() => setFrame(centered)}><RotateCcw /></button>
      </header>
      <div className={ui.stage}>
        <div className={ui.mask} ref={mask} tabIndex={0} role="group"
          aria-label="Область фото" aria-describedby="crop-help"
          onKeyDown={e => {
            const step = e.shiftKey ? .08 : .02;
            const delta = { ArrowLeft: [-step,0], ArrowRight: [step,0], ArrowUp: [0,-step], ArrowDown: [0,step] }[e.key];
            if (delta) setFrame(old => constrain(source, old, origin, { x: delta[0], y: delta[1] }, 1));
            else if (e.key === "+" || e.key === "=") zoom(1.15);
            else if (e.key === "-") zoom(1/1.15);
            else return;
            e.preventDefault();
          }}
          onPointerDown={e => {
            if (e.button !== 0 || pointers.current.size >= 2) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            pointers.current.set(e.pointerId, locate(e, e.currentTarget));
            e.currentTarget.dataset.moving = "";
          }} onPointerMove={move} onPointerCancel={end} onPointerUp={end} onLostPointerCapture={end}>
          <Image unoptimized draggable={false} src={source.url} width={source.width} height={source.height} alt=""
            style={previewStyle({ ...source, frame })} />
          <svg viewBox="0 0 300 300" aria-hidden="true">
            <circle cx="150" cy="150" r="149" fill="none" stroke="white" strokeWidth="1.6" strokeDasharray="5 5" />
            <path d="M100 10V290 M200 10V290 M10 100H290 M10 200H290" stroke="#fff9" strokeWidth=".8" />
          </svg>
        </div>
      </div>
      <p id="crop-help"><span>Перетащи фото или приблизь двумя пальцами</span><span>Перетащи фото и приблизь колесом мыши</span>
        <span className="visually-hidden">Стрелки для перемещения, плюс и минус для масштаба.</span></p>
      <div className={ui.tools}>
        <button type="button" aria-label="Уменьшить" disabled={frame.scale <= 1} onClick={() => zoom(1/1.2)}><Minus /></button>
        <output>{percent}%</output>
        <button type="button" aria-label="Увеличить" disabled={frame.scale >= 5} onClick={() => zoom(1.2)}><Plus /></button>
      </div>
      <button type="button" className={ui.done} onClick={() => accept({ ...source, frame })}>Готово</button>
    </div>
  </dialog>;
}

function locate(e: {clientX: number; clientY: number}, node: HTMLElement): Point {
  const rect = node.getBoundingClientRect();
  return { x: (e.clientX-rect.left)/rect.width - .5, y: (e.clientY-rect.top)/rect.height - .5 };
}

function constrain(photo: Picture, old: Frame, start: Point, end: Point, ratio: number) {
  const scale = Math.max(1, Math.min(5, old.scale * ratio));
  const { w, h } = geometry(photo, { ...old, scale });
  // Keep the source pixel under the gesture's centre fixed during a pinch.
  const limit = (axis: keyof Point, extent: number) => {
    const shift = end[axis] + (old[axis] - start[axis]) * scale / old.scale;
    return Math.max((1 - extent) / 2, Math.min((extent - 1) / 2, shift));
  };
  return { scale, x: limit("x", w), y: limit("y", h) };
}
