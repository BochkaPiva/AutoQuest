export const GAME_CODE_LENGTH = 5;

export function normalizeGameCode(raw: string): string | null {
  const code = raw.trim();
  return code.length === GAME_CODE_LENGTH && /^[A-Za-z0-9]+$/.test(code)
    ? code.toUpperCase()
    : null;
}
