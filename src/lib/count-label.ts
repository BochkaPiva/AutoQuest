const plural = new Intl.PluralRules("ru");
export function countLabel(value: number, one: string, few: string, many: string) {
  const form = plural.select(value);
  return `${value} ${form === "one" ? one : form === "few" ? few : many}`;
}
