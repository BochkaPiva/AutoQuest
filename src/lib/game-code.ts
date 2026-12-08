export const GAME_CODE_LENGTH = 5;
export const GAME_CODE_PATTERN = "[A-Za-z0-9]+";
const codeCharacters = new RegExp(`^${GAME_CODE_PATTERN}$`);

export function normalizeGameCode(raw: string): string | null {
  const code = raw.trim();
  return code.length === GAME_CODE_LENGTH && codeCharacters.test(code)
    ? code.toUpperCase()
    : null;
}
