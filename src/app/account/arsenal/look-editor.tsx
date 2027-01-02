"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Check, LockKeyhole, RotateCcw, X } from "lucide-react";
import { earnedMedals } from "@/lib/player-rewards";
import type { PlayerCardData } from "@/lib/player-card";
import { accentHint, sceneHint, accentKeys, accents, accentStyle, adminBackdrops, backdropKeys, backdrops, defaultLook, requirement, rewardScenes, type Backdrop } from "@/lib/profile-look";
import { ProfileLeaveGuard } from "../profile-leave-guard";
import { Portrait } from "../portrait";
import { savePlayerLook } from "../look-actions";
import ui from "../look.module.css";

const sections = { color: "Цвет", backdrop: "Фон", medals: "Медали" };

export function LookEditor({ card, medals, pinId, scene }: { scene?: Backdrop; pinId?: string; card: Pick<PlayerCardData,
  "nickname" | "avatarVersion" | "experience" | "progression" | "look" | "lookRevision">; medals: boolean }) {
  const initial = card.look ?? defaultLook;
  const earned = earnedMedals(card.progression);
  const incoming = earned.find(item => item.id === pinId);
  const index = incoming ? initial.pins.indexOf(incoming.id) : -1;
  const [look, setLook] = useState(() => scene ? { ...initial, backdrop: scene } : incoming && index === -1 && initial.pins.length < 3
    ? { ...initial, pins: [...initial.pins, incoming.id] } : initial);
  const [section, setSection] = useState<keyof typeof sections>(scene ? "backdrop" : medals ? "medals" : "color");
  const [slot, setSlot] = useState(index >= 0 ? index : Math.min(2, initial.pins.length));
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const locked = requirement(look, card.progression);
  const hint = section === "color" ? accentHint(look.accent) :
    section === "backdrop" ? sceneHint(look.backdrop) : null;

  function scenes(group: "base" | "reward" | "admin") {
    return <div className={ui.scenes}>{backdropKeys.filter(key =>
      (adminBackdrops.includes(key) ? "admin" : rewardScenes[key] ? "reward" : "base") === group)
      .map(key => <button type="button" key={key} data-backdrop={key}
        aria-pressed={look.backdrop === key} title={sceneHint(key)} onClick={() => { setError(""); setLook({ ...look, backdrop: key }); }}>
        <span>{backdrops[key]}</span>{requirement({ ...defaultLook, backdrop: key }, card.progression)
          ? <LockKeyhole size={15}/> : look.backdrop === key && <Check size={16}/>}
      </button>)}</div>;
  }

  function pin(id: string) {
    const next = [...look.pins];
    const index = next.indexOf(id);
    if (index >= 0) {
      if (slot >= next.length) { setSlot(index); return; }
      next[index] = next[slot];
    }
    next[slot] = id;
    setSlot(Math.min(2, next.length));
    setLook({ ...look, pins: next });
  }

  function save() {
    setError("");
    start(async () => {
      try {
        const response = await savePlayerLook(look, card.lookRevision ?? 0);
        if (response.error) setError(response.error);
        else router.replace("/account?saved=1");
      } catch {
        setError("Нет связи. Выбор сохранён на экране. Попробуй ещё раз.");
      }
    });
  }

  return <div className={ui.editor} style={accentStyle(look.accent)}>
    <ProfileLeaveGuard dirty={look.accent !== initial.accent || look.backdrop !== initial.backdrop ||
      look.pins.join() !== initial.pins.join()} pending={pending} />
    <div className={ui.preview} data-backdrop={look.backdrop}>
      <Portrait player={card} experience={card.experience} pins={look.pins} mode="preview"
        identity={<strong>@{card.nickname}</strong>} />
    </div>
    <fieldset className={ui.controls} disabled={pending}>
      <div className={ui.menu}>
        {(Object.keys(sections) as (keyof typeof sections)[]).map(key =>
          <button key={key} type="button" aria-pressed={section === key}
            onClick={() => setSection(key)}>{sections[key]}</button>)}
        <button aria-label="Отменить изменения" type="button" onClick={() => {
          setLook(initial); setError(""); setSlot(Math.min(2, initial.pins.length));
        }}><RotateCcw size={17} /></button>
      </div>
      {section === "color" && <>
        <h2>{accents[look.accent][0]}</h2>
        <div className={ui.palette}>{accentKeys.map(key => <button key={key} type="button"
          aria-pressed={look.accent === key} title={accentHint(key)} aria-label={accents[key][0]} style={accentStyle(key)}
          onClick={() => { setError(""); setLook({ ...look, accent: key }); }}>
          <span>{look.accent === key ? <Check /> : requirement({ ...defaultLook, accent: key }, card.progression)
            ? <LockKeyhole /> : null}</span>
        </button>)}</div>
      </>}
      {section === "backdrop" && <>
        <h2>Коллекция фонов</h2>
        {scenes("base")}
        <h2>За медали</h2>
        {scenes("reward")}
        {card.progression?.adminThemes === 1 && <>
          <h2>Для администраторов</h2>
          {scenes("admin")}
        </>}
      </>}
      {section === "medals" && <>
        <h2 className="visually-hidden">Витрина</h2>
        <p>Медали на витрине видны всем игрокам.</p>
        <div className={ui.slots}>
          {[0,1,2].map(n => <button type="button" aria-label={n === 0 ? "Главная медаль" : `Место ${n+1}`}
            key={n} aria-pressed={slot === n} disabled={n > look.pins.length} onClick={() => setSlot(n)}>
            {n === 0 ? "Главная" : n + 1}
          </button>)}
          {look.pins[slot] && <button type="button" onClick={() => {
            setLook({ ...look, pins: look.pins.filter((_, n) => n !== slot) });
          }}><X size={15} /> Снять</button>}
        </div>
        {incoming && initial.pins.length === 3 && !look.pins.includes(incoming.id) &&
          <button type="button" className={ui.replace} onClick={() => pin(incoming.id)}>Поставить «{incoming.name}» на место {slot + 1}</button>}
        {earned.length ? <div role="group" aria-label="Полученные медали" className={ui.choices}>{earned.map(item => <button type="button" key={item.id}
          aria-pressed={look.pins.includes(item.id)} aria-label={item.name} onClick={() => pin(item.id)}>
          <Image src={item.image} width={48} height={48} unoptimized alt="" />
          <span>{item.name}</span>
          {look.pins.includes(item.id) && <b>{look.pins.indexOf(item.id)+1}</b>}
        </button>)}</div> : <p>Зачти код, реши загадку или финишируй с экипажем, чтобы получить первую медаль.</p>}
      </>}
      <div className={ui.save}>
        <p role="status">{error || locked || hint}</p>
        <button type="button" disabled={!!locked || pending} onClick={save}>{pending ? "Сохраняем…" : "Сохранить"}</button>
      </div>
    </fieldset>
  </div>;
}
