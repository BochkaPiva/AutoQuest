"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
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
  updateThemeColor();
}

function updateThemeColor() {
  const theme = getTheme();
  const light = theme === "light" || (theme === "system" && window.matchMedia("(prefers-color-scheme: light)").matches);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", light ? "#f4f5f7" : "#0c0d0f");
}

function subscribe(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== themeKey && event.key !== null) return;
    applyTheme(event.newValue === "light" || event.newValue === "system" ? event.newValue : "dark");
    onChange();
  };
  const colorScheme = window.matchMedia("(prefers-color-scheme: light)");
  window.addEventListener(themeKey, onChange);
  window.addEventListener("storage", onStorage);
  colorScheme.addEventListener("change", updateThemeColor);
  updateThemeColor();
  return () => {
    window.removeEventListener(themeKey, onChange);
    window.removeEventListener("storage", onStorage);
    colorScheme.removeEventListener("change", updateThemeColor);
  };
}

export function ThemeControl() {
  const theme = useSyncExternalStore(subscribe, getTheme, () => "dark");
  const details = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);

  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      const menu = details.current;
      if (menu?.open && !event.composedPath().includes(menu)) menu.open = false;
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, []);

  function close(restoreFocus: boolean) {
    if (details.current) details.current.open = false;
    if (restoreFocus) summary.current?.focus();
  }

  function selectTheme(value: Theme) {
    applyTheme(value);
    try { localStorage.setItem(themeKey, value); } catch { /* The active tab can still switch themes. */ }
    window.dispatchEvent(new Event(themeKey));
    close(false);
  }

  return (
    <details className="theme-control" ref={details}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && details.current?.open) {
          event.preventDefault();
          close(true);
        }
      }}>
      <summary ref={summary} aria-label="Тема оформления" title="Тема оформления">
        <Icon name={options.find((option) => option.value === theme)?.icon ?? "moon"} />
      </summary>
      <div className="theme-options">
        {options.map((option) => (
          <button key={option.value} type="button" aria-pressed={option.value === theme}
            onClick={(event) => { selectTheme(option.value); if (event.detail === 0) summary.current?.focus(); }}>
            <Icon name={option.icon} /> {option.label}
            {option.value === theme && <Icon className="theme-check" name="check" />}
          </button>
        ))}
      </div>
    </details>
  );
}
