"use client";

import { useRef, useSyncExternalStore } from "react";
import { ChevronRight } from "lucide-react";
import { PlayerDialog } from "./player-dialog";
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
  const dialog = useRef<HTMLDialogElement>(null);
  const selected = options.find(option => option.value === theme) ?? options[0];

  function selectTheme(value: Theme) {
    applyTheme(value);
    try { localStorage.setItem(themeKey, value); } catch { /* The active tab can still switch themes. */ }
    window.dispatchEvent(new Event(themeKey));
    dialog.current?.close();
  }

  return <>
    <button type="button" className="player-row" aria-label="Тема оформления" aria-haspopup="dialog"
      aria-describedby="selected-theme" onClick={() => dialog.current?.showModal()}>
      <span className="player-row-icon theme-current"><Icon key={theme} name={selected.icon} /></span>
      <span className="player-row-text"><strong>Тема оформления</strong><small id="selected-theme">{selected.label}</small></span>
      <span className="player-row-end"><ChevronRight aria-hidden="true" /></span>
    </button>
    <PlayerDialog title="Оформление" dialog={dialog}>
      <div className="account-theme-choices">
        {options.map(option => <button key={option.value} type="button" aria-pressed={option.value === theme}
          onClick={() => selectTheme(option.value)}>
          <span className="theme-sample" aria-hidden="true">
            {option.value !== "light" && <span className="theme-screen theme-dark" />}
            {option.value !== "dark" && <span className="theme-screen theme-light" />}
            {option.value === theme && <Icon name="check" />}
          </span>
          {option.label}
        </button>)}
      </div>
    </PlayerDialog>
  </>;
}
