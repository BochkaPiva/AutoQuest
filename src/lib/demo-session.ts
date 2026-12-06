"use client";

import { useSyncExternalStore } from "react";
import { demoTasks } from "./demo-stages";

type Session = {
  deadline: number;
  index: number;
  solved: boolean;
  draft: string;
  hint: boolean;
  comments: boolean;
};

const key = "madzone-demo-v1";
let memory: string | null = null;
let volatile = false;

function readRaw() {
  if (volatile) return memory;
  try { return sessionStorage.getItem(key); } catch { return memory; }
}

function subscribe(callback: () => void) {
  window.addEventListener(key, callback);
  return () => window.removeEventListener(key, callback);
}

export function readDemoSession(): Session | null {
  const raw = readRaw();
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Session> | null;
    if (!value || !Number.isFinite(value.deadline) || typeof value.index !== "number"
      || !Number.isInteger(value.index) || value.index < 0 || value.index > demoTasks.length
      || typeof value.solved !== "boolean" || typeof value.hint !== "boolean"
      || typeof value.comments !== "boolean" || typeof value.draft !== "string") return null;
    return value as Session;
  } catch { return null; }
}

export function storeDemoSession(session: Session) {
  memory = JSON.stringify(session);
  try { sessionStorage.setItem(key, memory); } catch { volatile = true; }
  window.dispatchEvent(new Event(key));
}

export function useDemoSession() {
  const raw = useSyncExternalStore(subscribe, readRaw, () => null);
  return raw ? readDemoSession() : null;
}
