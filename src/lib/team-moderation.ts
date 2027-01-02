import type { Accent } from "./profile-look";
import type { CrewSeason } from "./player-card";
import { crewTitles } from "./player-rewards";

export type TeamCreation = { name: string; status: "pending" | "approved" | "rejected"; reason: string | null };
export type TeamProfile = {
  id: string; motto: string | null; hasPicture: boolean; canManage: boolean; deputies: string[];
  accent?: Accent;
  cover: string; title: string | null; finishes: number; seasonTitles?: CrewSeason[];
};

export const teamCovers = [
  { id: "night", label: "Ночной город", src: "/images/crew-night.webp" },
  { id: "factory", label: "Завод №7", src: "/images/factory-7.webp" },
  { id: "route", label: "Ночной маршрут", src: "/images/night-route.webp" },
  { id: "finale", label: "Финиш", src: "/images/landing-finale-960.webp" },
] as const;

export const teamTitles = crewTitles.map(({ key: id, name: label, finishes }) => ({ id, label, finishes }));

export function teamPictureUrl(id: string, application = false) {
  return `/api/team-picture/${id}${application ? "?application=1" : ""}`;
}
