"use client";

import { useState } from "react";
import { CalendarDays } from "lucide-react";
import { SelectField } from "@/components/select-field";

export function RoleTermInput({ date }: { date?: string }) {
  const [limited, setLimited] = useState(Boolean(date));
  const [until, setUntil] = useState(date ?? "");
  return <div className="control-role-term">
    <SelectField label="Срок действия" value={limited ? "dated" : "unlimited"} fitTrigger
      onValueChange={value => setLimited(value === "dated")} options={[
        { value: "unlimited", label: "Бессрочно" }, { value: "dated", label: "До даты" },
      ]} />
    {limited && <label>Последний день
      <span className="control-date-field">
        <input className="field" name="role-until" type="date" value={until} required onChange={event => setUntil(event.target.value)} />
        <CalendarDays aria-hidden="true" />
      </span>
      <small>Дата включительно, по омскому времени</small>
    </label>}
  </div>;
}
