export const gameMediaBucket = "game-stage-media";
export const gameMediaSlots = ["task", "riddle", "hint", "intro"] as const;
export type GameMediaSlot = (typeof gameMediaSlots)[number];
export const gameMediaEmptyText = "［Вложение］";

const mebibyte = 1024 * 1024;
const mediaLimits = {
  "application/pdf": 10 * mebibyte,
  "image/jpeg": 10 * mebibyte,
  "image/png": 10 * mebibyte,
  "image/webp": 10 * mebibyte,
  "image/avif": 10 * mebibyte,
  "audio/mpeg": 25 * mebibyte,
  "audio/mp4": 25 * mebibyte,
  "video/mp4": 45 * mebibyte,
  "video/webm": 45 * mebibyte,
} as const;

export type GameMediaMime = keyof typeof mediaLimits;
export type GameMedia = { id: string; mime: GameMediaMime; bytes: number };
export type StageMedia = Partial<Record<GameMediaSlot, GameMedia>>;

const extensions: Record<string, GameMediaMime> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", avif: "image/avif",
  mp3: "audio/mpeg", m4a: "audio/mp4", mp4: "video/mp4", webm: "video/webm",
};

export const gameMediaAccept = Object.keys(extensions).map(ext => `.${ext}`).join(",");

export function isGameMediaSlot(value: unknown): value is GameMediaSlot {
  return value === "task" || value === "riddle" || value === "hint" || value === "intro";
}

export function isGameMediaMime(value: unknown): value is GameMediaMime {
  return typeof value === "string" && Object.hasOwn(mediaLimits, value);
}

export function fileMediaMime(file: File) {
  if (!file.type && /\.pdf$/i.test(file.name)) return "application/pdf";
  return isGameMediaMime(file.type) ? file.type : extensions[file.name.split(".").at(-1)?.toLowerCase() ?? ""];
}

export function gameMediaLimit(mime: GameMediaMime) {
  return mediaLimits[mime];
}

export function draftMediaUrl(draft: string, id: string) {
  return `/api/operations/builder/${draft}/media?file=${id}`;
}

export function visibleRoomMediaUrl(game: string, position: number, slot: GameMediaSlot) {
  return `/api/games/${game}/media?stage=${position}&slot=${slot}`;
}
