"use client";

import Image from "next/image";
import { flushSync } from "react-dom";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { useDialogMotion } from "@/components/use-dialog-motion";
import ui from "./look.module.css";

export function MedalViewer({ medal, triggerClass, label, material, action, children }: {
  medal: { id: string; name: string; detail: string; image: string; largeImage: string };
  triggerClass: string; label: string; material: string; action?: ReactNode; children: ReactNode;
}) {
  const title = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const viewer = useRef<HTMLDialogElement>(null);
  const artwork = useRef<HTMLDivElement>(null);
  const [large, setLarge] = useState(false);
  const face = useRef<HTMLDivElement>(null);
  useDialogMotion(viewer);

  useEffect(() => {
    const target = artwork.current;
    const plane = face.current;
    if (!large || !target || !plane) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    function reset() {
      cancelAnimationFrame(frame);
      plane?.removeAttribute("style");
    }
    function follow(event: PointerEvent) {
      if (!target || !plane || !event.isPrimary || motion.matches || document.documentElement.hasAttribute("data-economy")) return;
      if (event.pointerType !== "mouse" && !target.contains(event.target as Node)) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const rect = target.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const unit = (value: number) => Math.min(1, Math.max(-1, value * 2 - 1));
        const x = unit((event.clientX - rect.left) / rect.width);
        const y = unit((event.clientY - rect.top) / rect.height);
        plane.style.transform = `perspective(660px) rotateY(${x * 16}deg) rotateX(${-y * 14}deg)`;
        plane.style.filter = `brightness(${1 + .09 * x - .07 * y})`;
      });
    }
    window.addEventListener("pointermove", follow);
    window.addEventListener("pointerup", reset);
    window.addEventListener("pointercancel", reset);
    window.addEventListener("blur", reset);
    document.addEventListener("pointerleave", reset);
    motion.addEventListener("change", reset);
    return () => {
      reset();
      window.removeEventListener("pointermove", follow);
      window.removeEventListener("pointerup", reset);
      window.removeEventListener("pointercancel", reset);
      window.removeEventListener("blur", reset);
      document.removeEventListener("pointerleave", reset);
      motion.removeEventListener("change", reset);
    };
  }, [large]);

  function show() {
    const button = opener.current;
    const dialog = viewer.current;
    const target = artwork.current;
    if (!button || !dialog || !target || dialog.open) return;
    const start = button.getBoundingClientRect();
    // Mount the title before showModal so the first action is never preselected.
    flushSync(() => setLarge(true));
    dialog.showModal();
    dialog.querySelector("h2")?.focus({ preventScroll: true });
    if (!target.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const end = target.getBoundingClientRect();
    const x = start.left + start.width / 2 - end.left - end.width / 2;
    const y = start.top + start.height / 2 - end.top - end.height / 2;
    target.animate([
      { transform: `translate(${x}px,${y}px) scale(${start.width / end.width}) rotate(-8deg)` },
      { transform: "scale(1.035) rotate(1deg)", offset: .78 },
      { transform: "none" },
    ], { duration: 380, easing: "cubic-bezier(.2,.8,.24,1)" });
  }
  return <>
    <button ref={opener} type="button" className={triggerClass} aria-label={label}
      aria-haspopup="dialog" onClick={show}>
      {children}
    </button>
    <dialog ref={viewer} aria-labelledby={title} className={ui.viewer} data-swipe-sheet=""
      onClick={event => {
        if (event.target === event.currentTarget) viewer.current?.close();
      }} onClose={() => {
        setLarge(false);
        opener.current?.focus({ preventScroll: true });
      }}>
      <div className={ui.showpiece} data-legacy={medal.id === "old-guard" || undefined} data-tilt-surface="" ref={artwork}>
        {large && <div className={ui.medalFace} ref={face}>
          <Image src={medal.image} width={220} height={220} alt="" unoptimized draggable={false} />
          <Image className={ui.detailArt} src={medal.largeImage} width={256} height={256}
            loading="eager" alt="" unoptimized draggable={false}
            onLoad={event => event.currentTarget.dataset.ready = ""}
            onError={event => event.currentTarget.hidden = true} />
        </div>}
      </div>
      {large && <div className={ui.caption} data-sheet-grip="">
        <small>{material}</small>
        <h2 id={title} tabIndex={-1}>{medal.name}</h2>
        <p>{medal.detail}</p>
        {action}
        <button type="button" aria-label="Закрыть" onClick={() => viewer.current?.close()}>
          <X aria-hidden="true" />
        </button>
      </div>}
    </dialog>
  </>;
}
