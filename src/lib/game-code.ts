export const GAME_CODE_PATTERN = "[0-9]{3,7}";
export const LEGACY_CODE_PATTERN = "[A-Za-z0-9]{5}";
const numericCode = new RegExp(`^${GAME_CODE_PATTERN}$`);
const legacyCode = new RegExp(`^${LEGACY_CODE_PATTERN}$`);

export function isGameCode(value: string, allowLegacy = false) {
  return numericCode.test(value) || (allowLegacy && legacyCode.test(value));
}

export function normalizeGameCode(raw: string, numeric = true): string | null {
  const code = raw.trim();
  if (numeric) return isGameCode(code) ? code : null;
  return legacyCode.test(code) ? code.toUpperCase() : null;
}

// At the transport boundary the database determines the published route's format.
export function normalizeRoomCode(raw: string) {
  return normalizeGameCode(raw) ?? normalizeGameCode(raw, false);
}
