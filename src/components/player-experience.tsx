import type { PlayerExperienceData } from "@/lib/player-card";
import "./player-experience.css";

const format = new Intl.NumberFormat("ru-RU");

export function PlayerExperience({ experience }: { experience?: PlayerExperienceData }) {
  if (!experience) return null;

  const { level, xp, levelStartXp, nextLevelXp } = experience;
  const badge = <span className="player-experience-level">
    <span className="visually-hidden">Уровень </span><span aria-hidden="true">Ур. </span>{format.format(level)}
  </span>;

  if (xp === undefined) return <div className="player-experience player-experience-public">{badge}</div>;
  if (nextLevelXp === null) return <div className="player-experience player-experience-public">
    {badge}<span className="player-experience-count"><strong>{format.format(xp)}</strong> XP</span>
  </div>;

  return <div className="player-experience">
    {badge}
    <progress className="player-experience-bar" value={xp - levelStartXp} max={nextLevelXp - levelStartXp}
      aria-label="Опыт до следующего уровня" aria-valuetext={`До уровня ${format.format(level + 1)} осталось ${format.format(nextLevelXp - xp)} XP`} />
    <span className="player-experience-count"><strong>{format.format(xp)}</strong> / {format.format(nextLevelXp)} XP</span>
  </div>;
}
