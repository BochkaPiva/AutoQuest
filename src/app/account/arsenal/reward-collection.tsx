"use client";

import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { LockKeyhole } from "lucide-react";
import styles from "./rewards.module.css";

export type RewardRow = {
  id: string;
  name: string;
  group: string;
  material: string;
  detail: string;
  image: string;
  largeImage: string;
  earned: boolean;
  current?: boolean;
  season?: string;
  status: string;
  caption: string;
};

function RewardImage({ item, size }: { item: RewardRow; size: number }) {
  const large = size === 96;
  return <span className={styles.mark} data-locked={!item.earned}>
    <Image unoptimized src={large ? item.largeImage : item.image} alt="" width={size} height={size} />
    {!item.earned && <LockKeyhole size={large ? 18 : 12} aria-hidden="true" />}
  </span>;
}

export function RewardCollection({ rows, tab, team }: { rows: RewardRow[]; tab: "titles" | "medals"; team?: string }) {
  const requested = useSearchParams().get("reward");
  const isMedal = tab === "medals";
  const selected = rows.find(item => item.id === requested)
    ?? rows.findLast(item => isMedal ? item.earned : item.current) ?? rows[0];
  const sections = new Map<string, RewardRow[]>();
  for (const item of rows) {
    if (!sections.has(item.group)) sections.set(item.group, []);
    sections.get(item.group)!.push(item);
  }

  function select(id: string) {
    window.history.replaceState(null, "", `?tab=${tab}&reward=${id}`);
    if (window.matchMedia("(max-height: 550px) and (max-width: 899px)").matches) {
      document.getElementById("reward-preview")?.scrollIntoView({ block: "start" });
    }
  }

  return <div className={styles.layout}>
    <div id="reward-preview" className={styles.preview} aria-live="polite" aria-atomic="true">
      <RewardImage item={selected} size={96} />
      <div>
        <small>{selected.material} · {selected.group}</small>
        <h2>{selected.name}</h2>
        <p>{selected.detail}</p>
        {!selected.earned && <p className={styles.progress}>{selected.status.replace("\n", " · ")}</p>}
        {selected.season && <p className={styles.progress}>{selected.season}</p>}
      </div>
    </div>
    <div className={styles.collection}>
      {[...sections].map(([group, items]) => <section key={group} aria-label={group}>
        <div className={styles.heading}>
          <h2>{group}</h2>
          <span>{items.filter(item => item.earned).length} из {items.length}</span>
        </div>
        {group === "Титулы экипажей" && <p>{team ?? "Чтобы получать командные титулы, вступи в экипаж."}</p>}
        <ul>
          {items.map(item => <li key={item.id}>
            <button type="button" aria-pressed={item === selected} onClick={() => select(item.id)}>
              <RewardImage item={item} size={isMedal ? 48 : 32} />
              <span><strong>{item.name}</strong><small>{item.caption}</small></span>
              <span className={styles.status}>{item.status}</span>
            </button>
          </li>)}
        </ul>
      </section>)}
      <p>За свой код получаешь 10 XP, за загадку — 30 XP, за финиш экипажа — 50 XP.
        Места и командные титулы учитываются после утверждения итогов.</p>
    </div>
  </div>;
}
