"use client";

import Image from "next/image";
import { useState, useTransition, type ReactNode } from "react";
import { Check, LockKeyhole, Pin, ChevronDown, Trophy, Flag, Gauge } from "lucide-react";
import { SuccessToast } from "@/components/success-toast";
import { crewAwards, crewLevel, displayAwards, type CrewPin, type CrewRecord } from "@/lib/crew-rewards";
import { MedalViewer } from "../account/medal-viewer";
import { saveCrewDisplay } from "./actions";
import ui from "./showcase.module.css";

const format = new Intl.NumberFormat("ru", { maximumFractionDigits: 2 });
const sections = ["Состав", "Статистика", "Награды"];

export function CrewCrest({ record, children }: { record: CrewRecord; children: ReactNode }) {
  const { level, xp } = crewLevel(record);
  const medals = displayAwards(record);
  return <div className={ui.crest}>
    {children}
    <span className={ui.level} aria-label={`Уровень ${level}, ${xp} XP`}>{level} ур. · {format.format(xp)} XP</span>
    {medals.map(m => <MedalViewer key={m.id} medal={m} material={m.material}
      label={`Рассмотреть медаль «${m.name}»`} triggerClass={ui.orbit}>
      <Image src={m.image} width={66} height={66} alt="" unoptimized />
    </MedalViewer>)}
  </div>;
}

function Stats({ record: r }: { record: CrewRecord }) {
  const { level, xp, remaining } = crewLevel(r);
  const rows = [
    ["Лучшее место", r.best], ["В тройке", r.podiums],
    ["Доля побед", r.games ? format.format(100 * r.wins / r.games) + " %" : null],
    ["Зачётные игры", r.ranked], ["Очки в зачёте", format.format(r.points)],
  ];
  return <div className={ui.stats}>
    <div className={ui.metrics}>
      {([[Flag, "Игры", r.games], [Trophy, "Победы", r.wins], [Gauge, "Среднее место", r.mean === null ? "—" : format.format(r.mean)]] as const).map(
        ([Symbol, label, value]) => <div key={label}>
          <Symbol size={19} aria-hidden="true" />
          <strong>{value}</strong><span>{label}</span>
        </div>)}
    </div>
    <div className={ui.progress}>
      <strong>Уровень {level}</strong><span>{format.format(xp)} XP</span>
      <progress aria-label="Прогресс уровня" value={500 - remaining} max={500} />
      <small>До уровня {level + 1} осталось {remaining} XP</small>
    </div>
    {r.games > 0 ? <>
      <dl className={ui.rows}>{rows.map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value ?? "—"}</dd></div>)}</dl>
      <div className={ui.places}><span>Последние места<small>Сначала новые</small></span>
        {r.recent.map((place, i) => <strong key={i} data-top={place <= 3 || undefined}>{place}</strong>)}
      </div>
    </> : <p className={ui.muted}>Статистика появится после первого утверждённого финиша.</p>}
    <details className={ui.how}>
      <summary>Как считаем прогресс<ChevronDown size={16} aria-hidden="true" /></summary>
      <p>За финиш команда получает 100 XP, за попадание в тройку ещё 50 XP, за победу ещё 50 XP. Каждые 500 XP открывают новый уровень.</p>
      <p>Учитываем утверждённые результаты за все сезоны без дисквалификаций. Очки дают только зачётные игры. При пересмотре итоги временно исключаем.</p>
    </details>
  </div>;
}

function Awards({ record, team, manager, onSaved }: { onSaved: () => void; record: CrewRecord; team: string; manager: boolean }) {
  const medals = crewAwards(record);
  const pinned = displayAwards(record).map(m => m.key);
  const [draft, setDraft] = useState<CrewPin[] | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const chosen = draft ?? pinned;
  const changed = chosen.join() !== pinned.join();
  function toggle(key: CrewPin) {
    setError("");
    setDraft(chosen.includes(key) ? chosen.filter(k => k !== key) : [...chosen, key]);
  }
  function save() {
    setError("");
    start(async () => {
      try {
        const problem = await saveCrewDisplay(team, chosen, record.revision);
        if (problem) return setError(problem);
        setDraft(null);
        onSaved();
      } catch {
        setError("Нет связи. Выбор сохранён на экране, попробуй ещё раз.");
      }
    });
  }
  return <div className={ui.awards}>
    <div className={ui.awardHeading}><strong>Витрина</strong><span>{chosen.length} из 3</span></div>
    <p className={ui.muted}>{manager ? chosen.length === 3 ? "Сними одну медаль, чтобы закрепить другую." :
      "Закрепи медали для профиля и списка на игру." : "Медали растут вместе с результатами команды."}</p>
    {medals.map(m => {
      const picked = chosen.includes(m.key);
      return <div key={m.key} className={ui.award}>
        <MedalViewer medal={m} material={m.rank ? m.material : "Пока закрыта"} triggerClass={ui.inspect}
          label={`Рассмотреть медаль «${m.name}»`}
          action={<div className={ui.goals} aria-label="Пороги уровней">{m.goals.map((goal, i) =>
            <span key={goal} data-earned={m.rank > i || undefined}>{goal}</span>)}</div>}>
          <Image unoptimized src={m.image} alt="" width={64} height={64} data-locked={!m.rank || undefined}/>
          <span><strong>{m.name}</strong><small>{m.detail}</small>
            <span className={ui.steps} aria-label={`Ступень ${m.rank} из 5`}>
              {m.goals.map(goal => <i key={goal} data-earned={goal <= m.value || undefined} />)}
            </span>
          </span>
        </MedalViewer>
        {!m.rank ? <LockKeyhole size={17} aria-label="Закрыта" /> :
          manager ? <button className={ui.pin} aria-pressed={picked} disabled={pending || !picked && chosen.length >= 3}
            aria-label={`${picked ? "Снять" : "Закрепить"} «${m.name}»`} onClick={() => toggle(m.key)}>
            {picked ? <Check size={20} /> : <Pin size={18} />}
          </button> : picked && <Pin aria-label="На витрине" size={17} />}
      </div>;
    })}
    {error && <p className="form-note error" role="alert">{error} <button type="button" onClick={() => location.reload()}>Обновить</button></p>}
    {manager && changed && <div className={ui.controls}>
      <button disabled={pending} onClick={() => { setDraft(null); setError(""); }}>Отмена</button>
      <button disabled={pending} onClick={save}>{pending ? "Сохраняем…" : "Сохранить витрину"}</button>
    </div>}
  </div>;
}

export function CrewPanels({ record, team, manager, children, count, members }: {
  count: string; members: number;
  record: CrewRecord; team: string; manager: boolean; children: ReactNode;
}) {
  const [saved, setSaved] = useState<object | null>(null);
  const [tab, select] = useState(0);
  return <>
    <div className={ui.nav} role="group" aria-label="Разделы экипажа">
      <h2 id="crew-roster" aria-label={`Состав · ${count}`}>
        <button aria-pressed={tab === 0} onClick={() => select(0)} aria-label="Состав">
          Состав <span className={ui.count} aria-hidden="true">{members}</span>
          <span className={ui.srOnly}>{count}</span>
        </button>
      </h2>
      {sections.slice(1).map((label, index) =>
        <button key={label} aria-pressed={index + 1 === tab} onClick={() => select(index + 1)}>{label}</button>
      )}
    </div>
    <div className={ui.panel} hidden={tab !== 0}>{children}</div>
    {tab === 1 && <div className={ui.panel}><Stats record={record} /></div>}
    <div className={ui.panel} hidden={tab !== 2}>
      <Awards onSaved={() => setSaved({})} key={record.revision} team={team} record={record} manager={manager} />
    </div>
    {saved && <SuccessToast message="Витрина сохранена" event={saved} />}
  </>;
}
