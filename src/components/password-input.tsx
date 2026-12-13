"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState, type ComponentProps } from "react";

export function PasswordInput({ id, ...props }: ComponentProps<"input"> & { id: string }) {
  const [visible, setVisible] = useState(false);
  const Toggle = visible ? EyeOff : Eye;
  const field = props.name === "confirm" ? "повтор пароля" : "пароль";
  return <div className="password-input">
    <input {...props} id={id} type={visible ? "text" : "password"} />
    <button type="button" aria-controls={id} aria-label={(visible ? "Скрыть " : "Показать ") + field}
      onClick={() => setVisible(!visible)}><Toggle aria-hidden="true" /></button>
  </div>;
}
