export const maxRiddleVariants = 10;
export const maxRiddleAnswerLength = 120;

export function validRiddleAnswer(value: string) {
  return value.trim().length > 0 && !/[\r\n]/.test(value) && [...value].length <= maxRiddleAnswerLength;
}

export function riddleMatches(variant: string, answer: string) {
  const literal = variant.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${literal}(?![\\s\\S])`, "iu").test(answer);
}
