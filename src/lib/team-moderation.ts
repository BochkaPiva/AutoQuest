export type TeamCreation = { name: string; status: "pending" | "approved" | "rejected"; reason: string | null };
export type TeamProfile = {
  id: string; motto: string | null; hasPicture: boolean; canManage: boolean; deputies: string[];
  cover: string; title: string | null; finishes: number;
};

export const teamCovers = [
  { id: "night", label: "Ночной город", src: "/images/crew-night.webp" },
  { id: "factory", label: "Завод №7", src: "/images/factory-7.webp" },
  { id: "route", label: "Ночной маршрут", src: "/images/night-route.webp" },
  { id: "finale", label: "Финиш", src: "/images/landing-finale-960.webp" },
] as const;

export const teamTitles = [
  { id: "signal", label: "Экипаж на связи", finishes: 1 },
  { id: "beam", label: "Дальний свет", finishes: 5 },
  { id: "route", label: "Знатоки маршрута", finishes: 15 },
  { id: "landmark", label: "Городской ориентир", finishes: 35 },
  { id: "legend", label: "Легендарный экипаж", finishes: 75 },
] as const;

export function teamPictureUrl(id: string, application = false) {
  return `/api/team-picture/${id}${application ? "?application=1" : ""}`;
}
