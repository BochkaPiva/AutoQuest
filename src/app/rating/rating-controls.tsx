"use client";

import Link from "next/link";
import { ArrowDownToLine, CircleHelp } from "lucide-react";
import { CityFilter, type CityFilterOption } from "@/components/city-filter";
import { FilterSheet } from "@/components/filter-sheet";
import styles from "./rating.module.css";

export function OwnStandingJump({ id }: { id: string }) {
  return <button className={styles.iconButton} type="button" aria-label="Перейти к своей позиции" onClick={() => {
    const row = document.getElementById(id);
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: "nearest" });
  }}><ArrowDownToLine aria-hidden="true" /></button>;
}

export function RatingControls({ city, cities, player }: { city: string; cities: CityFilterOption[]; player: boolean }) {
  return <div className={styles.scope}>
    <CityFilter title="Город рейтинга" value={city} options={cities} />
    <FilterSheet label="Правила зачёта" title="Правила зачёта" className={styles.iconButton}
      button={<CircleHelp aria-hidden="true" />}>
      <div className={styles.rules}>
        <p>Результаты появляются после утверждения итогов зачётных игр. Город определяется по месту проведения игры.</p>
        {player ? <p>Игрок получает 1 очко за зачтённый код и 3 за решённую загадку. Вклад учитывается за игроком, в том числе когда он выступает гостем.</p>
          : <p>Экипажи получают 10 очков за первое место, 7 за второе, 5 за третье и 3 за четвёртое. Остальные финишировавшие получают 1 очко.</p>}
        <p>При равном результате участники делят место.</p>
        <Link className="button secondary" href="/how-to-play/results">Как подводят итоги</Link>
      </div>
    </FilterSheet>
  </div>;
}
