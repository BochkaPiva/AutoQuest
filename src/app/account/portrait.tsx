"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useDialogMotion } from "@/components/use-dialog-motion";
import { Pencil, X } from "lucide-react";
import { PlayerAvatar } from "@/components/player-card";
import type { PlayerExperienceData, PlayerPortrait } from "@/lib/player-card";
import { playerMedals, tierNames } from "@/lib/player-rewards";
import ui from "./look.module.css";

const format = new Intl.NumberFormat("ru");
type PortraitProps = {
  player: PlayerPortrait;
  experience?: PlayerExperienceData;
  pins: string[];
  mode: "own" | "public" | "preview";
  identity: ReactNode;
};

function AvatarViewer({ player, children }: { player: PlayerPortrait; children: ReactNode }) {
  const opener = useRef<HTMLButtonElement>(null);
  const viewer = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  useDialogMotion(viewer);

  function show() {
    const dialog = viewer.current;
    const target = frame.current;
    if (!dialog || dialog.open || !opener.current || !target) return;
    const start = opener.current.getBoundingClientRect();
    dialog.showModal();
    if (!target.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const end = target.getBoundingClientRect();
    target.animate([
      { transform: `translate(${start.left - end.left}px,${start.top - end.top}px) scale(${start.width / end.width})`,
        borderRadius: "50%" },
      { transform: "none", borderRadius: "5%" },
    ], { duration: 290, easing: "cubic-bezier(.2,.8,.2,1)" });
  }

  return <>
    <button ref={opener} type="button" className={ui.zoom} aria-label="Аватар игрока"
      aria-haspopup="dialog" onClick={show}>{children}</button>
    <dialog ref={viewer} aria-label={`Аватар игрока @${player.nickname}`} className={`${ui.viewer} ${ui.lightbox}`}
      data-swipe-sheet="" onClose={() => opener.current?.focus({ preventScroll: true })}
      onClick={() => viewer.current?.close()}>
      <div ref={frame} data-sheet-grip="" className={ui.fullPhoto}>
        <PlayerAvatar player={player} size={512} />
      </div>
      <div className={ui.caption}>
        <button type="button" aria-label="Закрыть" onClick={() => viewer.current?.close()}>
          <X aria-hidden="true" />
        </button>
      </div>
    </dialog>
  </>;
}

function MedalReveal({ medal, owner }: { medal: (typeof playerMedals)[number]; owner: boolean }) {
  const title = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const viewer = useRef<HTMLDialogElement>(null);
  const artwork = useRef<HTMLDivElement>(null);
  const [large, setLarge] = useState(false);
  useDialogMotion(viewer);

  function show() {
    const button = opener.current;
    const dialog = viewer.current;
    const target = artwork.current;
    if (!button || !dialog || !target || dialog.open) return;
    const start = button.getBoundingClientRect();
    dialog.showModal();
    setLarge(true);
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
    <button ref={opener} type="button" className={ui.charmPress} aria-label={medal.name}
      aria-haspopup="dialog" onClick={show}>
      <Image width={72} height={72} alt="" src={medal.image} unoptimized />
    </button>
    <dialog ref={viewer} aria-labelledby={title} className={ui.viewer} data-swipe-sheet=""
      onClick={event => {
        if (event.target === event.currentTarget) viewer.current?.close();
      }} onClose={() => {
        setLarge(false);
        opener.current?.focus({ preventScroll: true });
      }}>
      <div className={ui.showpiece} data-legacy={medal.id === "old-guard" || undefined} data-sheet-grip="" ref={artwork}>
        <Image src={medal.image} width={220} height={220} alt="" unoptimized draggable={false} />
        {large && <Image className={ui.detailArt} src={medal.largeImage} width={256} height={256}
          loading="eager" alt="" unoptimized draggable={false}
          onLoad={event => event.currentTarget.dataset.ready = ""}
          onError={event => event.currentTarget.hidden = true} />}
      </div>
      <div className={ui.caption}>
        <small>{tierNames[medal.tier]}</small>
        <h2 id={title}>{medal.name}</h2>
        <p>{medal.detail}</p>
        {owner && <Link href={`/account/arsenal?tab=backgrounds&panel=medals&pin=${medal.id}`}>
          <Pencil size={15} aria-hidden="true" />Изменить витрину
        </Link>}
        <button type="button" aria-label="Закрыть" onClick={() => viewer.current?.close()}>
          <X aria-hidden="true" />
        </button>
      </div>
    </dialog>
  </>;
}

export function Portrait({ player, experience, pins, mode, identity }: PortraitProps) {
  const [open, setOpen] = useState(false);
  const badge = useRef<HTMLButtonElement>(null);
  const details = useId();
  const canOpen = mode === "own" && experience?.xp !== undefined;
  const ratio = mode === "public" || experience?.xp === undefined || experience.nextLevelXp === null
    ? 1 : Math.max(0, Math.min(1, (experience.xp - experience.levelStartXp) /
        Math.max(1, experience.nextLevelXp - experience.levelStartXp)));

  useEffect(() => {
    if (!open) return;
    function outside(e: Event) {
      if (!badge.current?.contains(e.target as Node)) setOpen(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") { setOpen(false); badge.current?.focus(); }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const photo = <PlayerAvatar player={player} size={160} className={ui.photo} />;
  return <div className={ui.identity} data-open={open || undefined}>
    <div className={ui.orbit} data-count={pins.length}>
      <div className={ui.center}>
        <svg className={ui.ring} viewBox="0 0 128 128" aria-hidden="true">
          <circle cx="64" cy="64" r="61" stroke="currentColor" opacity=".16" />
          <circle cx="64" cy="64" r="61" pathLength="1" stroke="var(--look-ink)" strokeLinecap={ratio ? "round" : "butt"}
            strokeDasharray={`${ratio} 1`} transform="rotate(90 64 64)" />
        </svg>
        {mode === "preview" ? photo : <AvatarViewer player={player}>{photo}</AvatarViewer>}
        {mode === "own" && <Link className={`profile-edit-shortcut ${ui.edit}`} href="/account/edit"
          title="Настройки профиля" aria-label="Изменить профиль"><Pencil aria-hidden="true" /></Link>}
        {experience && (canOpen ? <button className={ui.level} type="button" ref={badge}
          aria-label={`Уровень ${experience.level}`} aria-expanded={open} aria-controls={details}
          onClick={() => setOpen(value => !value)}><b>{experience.level}</b></button> :
          <span className={ui.level}><b><span className="visually-hidden">Уровень </span>{experience.level}</b></span>)}
      </div>
      {pins.map(id => {
        const medal = playerMedals.find(item => item.id === id);
        if (!medal) return null;
        const icon = <Image width={72} height={72} alt="" src={medal.image} unoptimized />;
        return <div className={ui.charm} key={id}>
          {mode === "preview" ? icon :
            <MedalReveal medal={medal} owner={mode === "own"} />}
        </div>;
      })}
    </div>
    <div className={ui.reveal}>
      <div className={ui.name} inert={open} aria-hidden={open}>{identity}</div>
      {canOpen && <div id={details} className={ui.xp} aria-hidden={!open}>
        {experience.nextLevelXp === null ? <strong>Максимальный уровень</strong> :
          <strong>Ещё <em>{format.format(experience.nextLevelXp - experience.xp)} XP</em> до уровня {experience.level + 1}</strong>}
        <small>Всего {format.format(experience.xp)} XP</small>
      </div>}
    </div>
  </div>;
}
