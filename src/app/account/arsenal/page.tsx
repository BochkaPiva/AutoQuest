import { ProfileSettings } from "../profile-settings";
import { accentStyle, adminBackdrops, backdropKeys, rewardScenes } from "@/lib/profile-look";
import Link from "next/link";
import { LookEditor } from "./look-editor";
import { ThemeControl } from "@/components/theme-control";
import { seasonLabel } from "@/lib/game-results";
import type { PlayerCardData } from "@/lib/player-card";
import {
  competitiveTitles, crewTitle, crewTitles, medalProgress, playerMedals, playerTitle, playerTitles, seasonTitle, tierNames,
} from "@/lib/player-rewards";
import { requirePlayer } from "@/lib/supabase/profile-session";
import { RewardCollection, type RewardRow } from "./reward-collection";
import styles from "./rewards.module.css";

export const metadata = { title: "Награды" };

const options = [["medals", "Медали"], ["titles", "Титулы"], ["backgrounds", "Оформление"]];

function medals(card: PlayerCardData): RewardRow[] {
  return playerMedals.map(item => {
    const { earned, counts } = medalProgress(item, card.progression);
    const progress = counts.map(({ metric, value, goal }) => {
      const label = metric === "eCodes" ? "Коды " : metric === "eGames" ? "Игры " :
        item.id === "tempo-change" ? metric === "classicFinishes" ? "Классика " : "Спринт " : "";
      return `${label}${value === undefined ? "—" : Math.min(value, goal)} / ${goal}`;
    });
    const status = earned ? "Получена" : item.id === "old-guard" ? "Памятная" : counts.length ? progress.join("\n") : "Недоступна";
    const backdrop = backdropKeys.find(key => rewardScenes[key] === item.id);
    const target = item.tier !== "graphite" ? String(counts[0].goal) : undefined;
    return { ...item, earned, status, target, backdrop, caption: tierNames[item.tier], material: tierNames[item.tier] };
  });
}

function titles({ experience, team }: PlayerCardData): RewardRow[] {
  const level = experience?.level ?? 0;
  const activePlayer = playerTitle(level);
  const activeCrew = crewTitle(team?.finishes ?? 0, team?.title);
  return [
    ...playerTitles.map(item => ({
      ...item, caption: item.detail, earned: level >= item.level, current: activePlayer === item, material: tierNames[item.tier],
      status: activePlayer === item ? "Текущий" : level >= item.level ? "Открыт" : "Закрыт",
    })),
    ...crewTitles.map(item => {
      const earned = (team?.finishes ?? 0) >= item.finishes;
      const progress = team ? `${team.finishes ?? "—"} / ${item.finishes}` : "Без экипажа";
      return { ...item, caption: item.detail, material: tierNames[item.tier], earned,
        status: activeCrew === item ? "Активен" : earned ? "Открыт" : progress };
    }),
    ...competitiveTitles.map(item => {
      const wins = team?.seasonTitles?.filter(result => seasonTitle(result.place) === item) ?? [];
      const seasons = wins.map(result => `${result.city} · ${seasonLabel(result.startsOn)} · ${result.place}-е место`);
      const status = item.id === "crew-tournament-champion" ? "Недоступен" : !team ? "Без экипажа" : wins.length ? "Открыт" : "Закрыт";
      return { ...item, material: tierNames[item.tier], caption: seasons.join("\n") || tierNames[item.tier],
        season: seasons[0], earned: wins.length > 0, status };
    }),
  ];
}

export default async function Arsenal({ searchParams }: { searchParams: Promise<{ tab?: string; panel?: string; pin?: string; scene?: string }> }) {
  const [session, query] = await Promise.all([requirePlayer("/account/arsenal"), searchParams]);
  const result = await session.supabase.rpc("player_card");
  const card = result.data as PlayerCardData | null;
  const active = query.tab === "backgrounds" || query.tab === "titles" ? query.tab : "medals";
  if (active === "backgrounds") return <ProfileSettings appearance accent={card?.look?.accent}>
    {card?.own && !result.error ? <LookEditor medals={query.panel === "medals"} pinId={query.pin}
      scene={backdropKeys.find(key => key === query.scene && (!adminBackdrops.includes(key) || card.progression?.adminThemes === 1))}
      card={{ nickname: card.nickname, avatarVersion: card.avatarVersion, progression: card.progression,
        experience: card.experience, look: card.look, lookRevision: card.lookRevision }} />
      : <div className="player-panel" role="alert">Оформление пока недоступно.
        <a className="player-button player-button-secondary" href="/account/arsenal?tab=backgrounds">Повторить</a>
      </div>}
  </ProfileSettings>;
  return <main id="main" style={accentStyle(card?.look?.accent)} className={`player-page ${styles.arsenal}`}>
    <div className={styles.theme}><ThemeControl /></div>
    <h1>Награды</h1>
    <nav className={`${styles.tabs} mz-choices`} aria-label="Награды">
      {options.map(([value, name]) => <Link key={value} href={`/account/arsenal?tab=${value}`}
        scroll={false} aria-current={active === value ? "page" : undefined}><span>{name}</span></Link>)}
    </nav>
    {!card?.own || result.error || (active === "medals" && !card.progression) || (active === "titles" && !card.experience)
      ? <div className="player-panel" role="alert">
        <p>Не удалось открыть коллекцию. Проверь связь и попробуй ещё раз.</p>
        <a className="player-button player-button-secondary" href={`/account/arsenal?tab=${active}`}>Повторить</a>
      </div>
      : <RewardCollection pinned={card.look?.pins} tab={active} rows={active === "medals" ? medals(card) : titles(card)} team={card.team?.name} />}
  </main>;
}
