import type { Json } from "./database.types";

export function jsonObject(value: Json | null) {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value : null;
}
