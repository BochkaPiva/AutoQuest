"use client";

import { useRef, useSyncExternalStore } from "react";
import { Icon } from "./icons";

const options = [
  { value: "dark", icon: "moon", label: "Тёмная" },
  { value: "light", icon: "sun", label: "Светлая" },
  { value: "system", icon: "system", label: "Как в системе" },
] as const;

type Theme = (typeof options)[number]["value"];

const themeKey = "madzone-theme";
function getTheme(): Theme {
  const value = document.documentElement.dataset.theme;
  return value === "system" || value === "light" ? value : "dark";
}

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
}

function subscribe(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== themeKey && event.key !== null) return;
    applyTheme(event.newValue === "light" || event.newValue === "system" ? event.newValue : "dark");
    onChange();
  };
  window.addEventListener(themeKey, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(themeKey, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

export function ThemeControl() {
  const theme = useSyncExternalStore(subscribe, getTheme, () => "dark");
  const details = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);

  function close() {
    if (details.current) details.current.open = false;
    summary.current?.focus();
  }

  function selectTheme(value: Theme) {
    applyTheme(value);
    try { localStorage.setItem(themeKey, value); } catch { /* The active tab can still switch themes. */ }
    window.dispatchEvent(new Event(themeKey));
    close();
  }

  return (
    <details className="theme-control" ref={details}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget) && details.current) details.current.open = false;
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && details.current?.open) {
          event.preventDefault();
          close();
        }
      }}>
      <summary ref={summary} aria-label="Тема оформления" title="Тема оформления">
        <Icon name={options.find((option) => option.value === theme)?.icon ?? "moon"} />
      </summary>
      <div className="theme-options">
        {options.map((option) => (
          <button key={option.value} type="button" aria-pressed={option.value === theme}
            onClick={() => selectTheme(option.value)}>
            <Icon name={option.icon} /> {option.label}
            {option.value === theme && <Icon className="theme-check" name="check" />}
          </button>
        ))}
      </div>
    </details>
  );
}
