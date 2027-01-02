import type { CSSProperties } from "react";
import { medalProgress, playerMedals } from "./player-rewards";
import type { PlayerProgression } from "./player-card";

export const accents = {
  lime: ["Лайм", "#d9ff43", "#52690a"],
  ice: ["Лёд", "#79e9ff", "#006879"],
  iris: ["Ирис", "#cca5ff", "#7141aa"],
  rose: ["Сакура", "#ffa5bf", "#a0315d"],
  amber: ["Янтарь", "#ffc080", "#904413"],
  mint: ["Мята", "#94ffc9", "#00714c"],
  coral: ["Коралл", "#ff947d", "#aa3927"],
  blue: ["Ультрамарин", "#87acff", "#294cca"],
  cherry: ["Вишня", "#ff7197", "#b11546"],
  lemon: ["Лимон", "#ffe869", "#826100"],
  turquoise: ["Бирюза", "#39e2cc", "#00726a"],
  pearl: ["Перламутр", "#e7dff9", "#604c7f"],
} as const;

export const backdrops = {
  plain: "Сияние", city: "Ночной город", radio: "Эфир", track: "Трасса",
  aurora: "Северное сияние", pulse: "Пульс", orbit: "Орбиты",
  facets: "Грани", eclipse: "Затмение", zero: "Нулевой километр",
  apex: "Апекс", duet: "Дуэт", polar: "Полюс",
  radar: "Радар", prism: "Призма",
};
export const rewardScenes: Partial<Record<Backdrop, string>> = {
  zero: "old-guard", apex: "tempo-change", duet: "sync-crew", polar: "clean-master",
};
export const adminBackdrops = ["radar", "prism"];
export type Accent = keyof typeof accents;
export type Backdrop = keyof typeof backdrops;
export type ProfileLook = { accent: Accent; backdrop: Backdrop; pins: string[] };
export const defaultLook: ProfileLook = { accent: "lime", backdrop: "plain", pins: [] };
export const accentKeys = Object.keys(accents) as Accent[];
export const backdropKeys = Object.keys(backdrops) as Backdrop[];

export function accentStyle(key: Accent = "lime") {
  const [, fill, ink] = accents[key] ?? accents.lime;
  const text = `light-dark(${ink}, ${fill})`;
  return {
    "--look": fill, "--look-ink": text, "--accent": text, "--focus": text,
    "--action": fill, "--v2-accent": fill, "--v2-accent-text": text, "--color-accent": fill,
    "--color-accent-hover": "color-mix(in srgb,var(--look) 80%,white)",
    "--color-accent-pressed": "color-mix(in srgb,var(--look) 86%,black)",
    "--color-accent-muted": "color-mix(in srgb,var(--look-ink) 10%,transparent)",
    "--color-accent-glow": "color-mix(in srgb,var(--look) 16%,transparent)",
  } as CSSProperties;
}

const starterColors: Accent[] = ["lime", "mint", "coral"];

export function accentHint(key: Accent) {
  if (starterColors.includes(key)) return key === "lime" ? "Фирменный цвет MADZONE" : "Доступен всем";
  return key === "pearl" ? "За медаль «Чистый маршрут»" : "За первый финиш";
}

export function sceneHint(key: Backdrop) {
  if (adminBackdrops.includes(key)) return "Только для администраторов";
  if (key === "radio") return "За первую разгаданную загадку";
  if (key === "track") return "За первый зачтённый код";
  const medal = playerMedals.find(item => item.id === rewardScenes[key]);
  return medal ? `За медаль «${medal.name}»` : "Доступен всем";
}

export function requirement(look: ProfileLook, progress?: PlayerProgression | null) {
  if (progress?.adminThemes === 1) return null;
  if (look.accent === "pearl") {
    if (!progress?.cleanFinishes) return "Получи медаль «Чистый маршрут»";
  } else if (!starterColors.includes(look.accent) && !progress?.finishes) return "Откроется после первого финиша";
  if (adminBackdrops.includes(look.backdrop)) return "Для администраторов";
  const reward = rewardScenes[look.backdrop];
  if (reward) {
    const medal = playerMedals.find(item => item.id === reward)!;
    if (!medalProgress(medal, progress).earned) return `Нужна медаль «${medal.name}»`;
  }
  if (look.backdrop === "radio" && !progress?.riddles) return "Реши первую загадку";
  if (look.backdrop === "track" && !progress?.codes) return "Зачти первый код";
  return null;
}
