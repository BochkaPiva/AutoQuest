"use client";

import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { preload } from "react-dom";
import { useLayoutEffect, useRef } from "react";
import { Check, Expand, LockKeyhole } from "lucide-react";
import { backdrops, type Backdrop } from "@/lib/profile-look";
import { MedalViewer } from "../medal-viewer";
import styles from "./rewards.module.css";

export type RewardRow = {
  id: string;
  name: string;
  group: string;
  material: string;
  tier: string;
  detail: string;
  image: string;
  largeImage: string;
  earned: boolean;
  current?: boolean;
  backdrop?: Backdrop;
  target?: string;
  season?: string;
  status: string;
  caption: string;
};

function RewardImage({ item, size }: { item: RewardRow; size: number }) {
  const large = size === 96;
  return <span className={styles.mark} data-locked={!item.earned}
    style={large ? { background: `center / contain no-repeat url("${item.image}")` } : undefined}>
    <Image unoptimized src={large ? item.largeImage : item.image} alt="" width={size} height={size}
      onLoad={large ? event => event.currentTarget.dataset.detailReady = "" : undefined}
      onError={large && item.largeImage !== item.image ? event => {
        if (event.currentTarget.getAttribute("src") !== item.image) event.currentTarget.src = item.image;
      } : undefined} />
    {!item.earned && !large && <LockKeyhole size={large ? 18 : 12} aria-hidden="true" />}
  </span>;
}

export function RewardCollection({ rows, tab, team, pinned }: { pinned?: string[]; rows: RewardRow[]; tab: "titles" | "medals"; team?: string }) {
  const requested = useSearchParams().get("reward");
  const isMedal = tab === "medals";
  const selected = rows.find(item => item.id === requested)
    ?? rows.findLast(item => isMedal ? item.earned : item.current) ?? rows[0];
  // Prioritise the lightweight preview, even if the corresponding row is far below the fold.
  preload(selected.image, { as: "image", fetchPriority: "high" });
  const sections = new Map<string, RewardRow[]>();
  for (const item of rows) {
    if (!sections.has(item.group)) sections.set(item.group, []);
    sections.get(item.group)!.push(item);
  }

  const source = useRef<DOMRect | null>(null);
  const preview = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const start = source.current;
    source.current = null;
    const target = preview.current?.querySelector("img");
    if (!start || !target || !target.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const end = target.getBoundingClientRect();
    const x = start.left + start.width / 2 - end.left - end.width / 2;
    const y = start.top + start.height / 2 - end.top - end.height / 2;
    if (end.bottom < 0 || end.top > innerHeight || !end.width) return;
    const flight = target.animate([
      { transform: `translate(${x}px, ${y}px) scale(${start.width / end.width})` },
      { transform: `translate(${x * .35 + 14}px, ${y * .28 - 14}px) scale(.93) rotate(-5deg)`, offset: .63 },
      { transform: "none" },
    ], { duration: 305, easing: "cubic-bezier(.2,.72,.26,1)" });
    return () => flight.cancel();
  }, [selected.id]);

  function select(id: string, button: HTMLButtonElement) {
    if (id === selected.id) {
      preview.current?.querySelector<HTMLButtonElement>("button[aria-haspopup=dialog]")?.click();
      return;
    }
    source.current = button.querySelector("img")?.getBoundingClientRect() ?? null;
    window.history.replaceState(null, "", `?tab=${tab}&reward=${id}`);
    if (window.matchMedia("(max-height: 550px) and (max-width: 899px)").matches) {
      document.getElementById("reward-preview")?.scrollIntoView({ block: "start" });
    }
  }

  const pin = isMedal && selected.earned && <Link className={styles.pin}
    href={`/account/arsenal?tab=backgrounds&panel=medals&pin=${selected.id}`}>
    {pinned?.includes(selected.id) ? "На витрине" : "На витрину"} <span aria-hidden="true">→</span>
  </Link>;
  const scene = selected.backdrop && <Link className={styles.pin}
    href={`/account/arsenal?tab=backgrounds&scene=${selected.backdrop}`}>
    Фон «{backdrops[selected.backdrop]}»
  </Link>;

  return <div className={styles.layout} data-collection={tab}>
    <div id="reward-preview" ref={preview} data-tier={selected.tier} className={styles.preview} aria-live="polite" aria-atomic="true">
      {isMedal ? <MedalViewer key={selected.id} triggerClass={styles.enlarge} medal={selected}
        label={`Рассмотреть медаль «${selected.name}»`} material={selected.material}
        action={<>{pin || <small>{selected.status}</small>}{scene}</>}>
        <RewardImage item={selected} size={96} />
        <Expand size={15} aria-hidden="true" />
      </MedalViewer> : <RewardImage key={selected.id} item={selected} size={96} />}
      <div key={selected.id + "-details"} className={styles.explanation}>
        <small>{selected.material}{isMedal ? selected.earned ? " · Получена" : " · Закрыта" : ""}</small>
        <h2>{selected.name}</h2>
        <p>{selected.detail}</p>
        {!selected.earned && <p className={styles.progress}>{selected.status.replace("\n", " · ")}</p>}
        {(pin || scene) && <div className={styles.actions}>{pin}{scene}</div>}
        {selected.season && <p className={styles.progress}>{selected.season}</p>}
      </div>
    </div>
    <div className={styles.collection}>
      {[...sections].map(([group, items]) => {
        const series = isMedal && !!items[0].target;
        const next = series ? items.find(item => !item.earned) : undefined;
        return <section key={group} aria-label={group} data-series={series || undefined}>
        <div className={styles.heading}>
          <h2>{group}</h2>
          <span>{next ? `${next.material} · ${next.status.replace("\n", " · ")}` :
            `${items.filter(item => item.earned).length} из ${items.length}`}</span>
        </div>
        {group === "Титулы экипажей" && <p>{team ?? "Чтобы получать командные титулы, вступи в экипаж."}</p>}
        <ul>
          {items.map(item => <li key={item.id}>
            <button type="button" data-next={item === next || undefined} aria-pressed={item === selected} onClick={event => select(item.id, event.currentTarget)}>
              <RewardImage item={item} size={isMedal ? 72 : 32} />
              <span className={styles.itemName}><strong>{item.name}</strong><small className={isMedal ? "visually-hidden" : undefined}>{item.caption}</small></span>
              {series && <span aria-hidden="true" className={styles.target}>
                {item.earned && <Check size={12}/>} {item.target}
              </span>}
              <span className={styles.status}>{isMedal && item.earned
                ? <><Check size={14} aria-hidden="true" /><span className="visually-hidden">{item.status}</span></>
                : item.status}</span>
            </button>
          </li>)}
        </ul>
      </section>;
      })}
      <details className="mz-explainer"><summary>Как начисляется опыт?</summary>
      <p>За свой код получаешь 10 XP, за загадку — 30 XP, за финиш экипажа — 50 XP.
        Места и командные титулы учитываются после утверждения итогов.</p></details>
    </div>
  </div>;
}
