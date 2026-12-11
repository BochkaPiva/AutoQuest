import { when } from "./control-data";
import { RoleTermInput } from "./role-term-input";

export function roleTerm(value?: string | null) {
  return value ? `До ${when(value, "Asia/Omsk", "date")}` : "Бессрочно";
}

export function RoleFields({ limit, expiresAt }: { limit?: number; expiresAt?: string | null }) {
  const date = expiresAt ? new Date(new Date(expiresAt).getTime() + 6 * 3_600_000).toISOString().slice(0, 10) : undefined;
  return <>
    {limit !== undefined && <label>Доступно игр<input className="field" name="role-games" type="number" defaultValue={limit}
      inputMode="numeric" min={0} max={10000} step={1} required /></label>}
    <RoleTermInput key={date ?? "unlimited"} date={date} />
  </>;
}
