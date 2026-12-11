"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { emptyBuilderPayload, type BuilderDraft, type BuilderPayload } from "@/lib/game-builder";

type Snapshot = { version: number; payload: BuilderPayload };
type LocalCopy = Snapshot & { sending?: Snapshot; updatedAt: number };
type Recovery = { key: string; data: LocalCopy };
type SaveError = "conflict" | "locked" | "forbidden" | "sign_in" | "invalid" | "invalid_media";
type Status = "saved" | "waiting" | "saving" | "retry" | SaveError;
const saveDelay = 700;
const editable = (status: BuilderDraft["status"]) => status === "draft" || status === "changes_requested";

function readCopy(key: string, storage: Storage): Recovery | undefined {
  try {
    const raw = JSON.parse(storage.getItem(key) ?? "null");
    const data: LocalCopy | undefined = raw && {
      version: raw.version, payload: raw.payload ?? raw.value, sending: raw.sending, updatedAt: raw.updatedAt ?? 0,
    };
    if (!data || !Number.isSafeInteger(data.version) || data.version < 1 || !Array.isArray(data.payload?.stages)) return;
    if (data.sending && (data.sending.version !== data.version || !Array.isArray(data.sending.payload?.stages))) return;
    return { key, data };
  } catch { return; }
}

export function useBuilderSave(scenario: BuilderDraft, player: string, readOnly: boolean) {
  const [payload, setPayload] = useState(() => ({ ...emptyBuilderPayload, ...scenario.payload }));
  const [version, setVersion] = useState(scenario.version);
  const [status, setStatus] = useState<Status>("saved");
  const [localSaved, setLocalSaved] = useState(true);
  const [online, setOnline] = useState(true);
  const [ready, setReady] = useState(false);
  const [recovery, setRecovery] = useState<Recovery>();
  const endpoint = `/api/operations/builder/${scenario.id}`;
  const prefix = `madzone-builder-v2/${player}/${scenario.id}/`;
  const pointer = prefix + "active";
  const legacyKey = `madzone-builder/${scenario.id}`;
  const key = useRef("");
  const retryCount = useRef(0);
  const running = useRef<Promise<number | null> | null>(null);
  const working = useRef({
    payload, confirmed: payload, version, status, sending: undefined as Snapshot | undefined,
  });

  const persist = useCallback(() => {
    const current = working.current;
    try {
      if (!key.current) return false;
      if (current.payload === current.confirmed && !current.sending) {
        localStorage.removeItem(key.current);
      } else {
        const copy: LocalCopy = { version: current.version, payload: current.payload,
          sending: current.sending, updatedAt: Date.now() };
        localStorage.setItem(key.current, JSON.stringify(copy));
      }
      return true;
    } catch { return false; }
  }, []);

  const transition = useCallback((value: Status) => {
    working.current.status = value;
    setStatus(value);
  }, []);

  const restore = useCallback(({ key: oldKey, data }: Recovery, fromLegacy = false) => {
    const current = working.current;
    const canRetry = data.version === current.version || Boolean(data.sending && data.version + 1 === current.version);
    current.payload = data.payload;
    current.version = data.version;
    current.sending = canRetry ? data.sending : undefined;
    setPayload(data.payload);
    setVersion(data.version);
    setRecovery(undefined);
    transition(canRetry ? "waiting" : "conflict");
    const stored = persist();
    setLocalSaved(stored);
    if (stored) {
      try {
        const storage = fromLegacy ? sessionStorage : localStorage;
        if (readCopy(oldKey, storage)?.data.updatedAt === data.updatedAt) storage.removeItem(oldKey);
      } catch { /* The active copy is already stored. */ }
    }
  }, [persist, transition]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (!readOnly) {
        key.current = prefix + crypto.randomUUID();
        try {
          const preferredKey = sessionStorage.getItem(pointer);
          sessionStorage.setItem(pointer, key.current);
          const preferred = preferredKey?.startsWith(prefix) ? readCopy(preferredKey, localStorage) : undefined;
          const legacy = readCopy(legacyKey, sessionStorage);
          if (preferred) {
            restore(preferred);
          } else if (legacy) {
            restore(legacy, true);
          } else {
            let newest: Recovery | undefined;
            for (let index = 0; index < localStorage.length; index += 1) {
              const candidate = localStorage.key(index);
              if (!candidate?.startsWith(prefix)) continue;
              const found = readCopy(candidate, localStorage);
              if (found && (!newest || found.data.updatedAt > newest.data.updatedAt)) newest = found;
            }
            if (newest) setRecovery(newest);
          }
        } catch { /* Editing can still use the server. */ }
      }
      setOnline(navigator.onLine);
      setReady(true);
    });
    const onConnection = () => { retryCount.current = 0; setOnline(navigator.onLine); };
    window.addEventListener("online", onConnection);
    window.addEventListener("offline", onConnection);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("online", onConnection);
      window.removeEventListener("offline", onConnection);
    };
  }, [legacyKey, pointer, prefix, readOnly, restore]);

  function edit(update: (value: BuilderPayload) => BuilderPayload) {
    const current = working.current;
    const payload = update(current.payload);
    if (payload === current.payload) return;
    current.payload = payload;
    setPayload(current.payload);
    if (["saved", "waiting", "invalid", "invalid_media"].includes(current.status)) transition("waiting");
    setLocalSaved(persist());
  }

  const saveNext = useCallback((): Promise<number | null> => {
    if (running.current) return running.current;
    const current = working.current;
    if (readOnly || !ready || !navigator.onLine || !["waiting", "saved", "retry"].includes(current.status))
      return Promise.resolve(null);
    if (current.payload === current.confirmed && !current.sending) return Promise.resolve(current.version);

    const snapshot = current.sending ?? { version: current.version, payload: current.payload };
    current.sending = snapshot;
    transition("saving");
    setLocalSaved(persist());
    const save = async () => {
      try {
        const response = await fetch(endpoint, { method: "PATCH", cache: "no-store",
          headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(8_000),
          body: JSON.stringify({ ...snapshot, player }) });
        if (response.status === 429 || response.status >= 500) throw new Error("Unavailable");
        const result = await response.json() as { version?: number; error?: SaveError };
        if (!response.ok) {
          current.sending = undefined;
          const error = result.error ?? "invalid";
          transition((error === "invalid" || error === "invalid_media") && current.payload !== snapshot.payload ? "waiting" : error);
          return null;
        }
        if (typeof result.version !== "number" || (result.version !== snapshot.version && result.version !== snapshot.version + 1))
          throw new Error("Invalid acknowledgement");
        current.confirmed = snapshot.payload;
        current.version = result.version;
        current.sending = undefined;
        retryCount.current = 0;
        setVersion(current.version);
        transition(current.payload === current.confirmed ? "saved" : "waiting");
        return current.version;
      } catch {
        retryCount.current += 1;
        transition("retry");
        return null;
      } finally {
        running.current = null;
        setLocalSaved(persist());
      }
    };
    running.current = save();
    return running.current;
  }, [endpoint, persist, player, readOnly, ready, transition]);

  useEffect(() => {
    if (!ready || !online || readOnly || (status !== "waiting" && status !== "retry")) return;
    const delay = status === "retry" ? Math.min(20_000, 1_000 * (2 ** retryCount.current)) : saveDelay;
    const timer = window.setTimeout(() => { void saveNext(); }, delay);
    return () => window.clearTimeout(timer);
  }, [online, payload, readOnly, ready, saveNext, status, version]);

  async function flush() {
    const current = working.current;
    while (current.payload !== current.confirmed || current.sending) {
      const saved = await saveNext();
      if (saved === null) return null;
    }
    return current.version;
  }

  async function loadServer(useLocal: boolean) {
    try {
      const response = await fetch(endpoint, { cache: "no-store", signal: AbortSignal.timeout(8_000) });
      if (!response.ok) return null;
      const snapshot: BuilderDraft = await response.json();
      if (!Array.isArray(snapshot.payload?.stages) || !Number.isSafeInteger(snapshot.version)) return null;
      if (useLocal && !editable(snapshot.status)) {
        transition("locked");
        return null;
      }
      const current = working.current;
      current.confirmed = { ...emptyBuilderPayload, ...snapshot.payload };
      current.version = snapshot.version;
      current.sending = undefined;
      if (!useLocal) {
        current.payload = current.confirmed;
        setPayload(current.payload);
      }
      setVersion(current.version);
      setLocalSaved(persist());
      transition(current.payload === current.confirmed ? "saved" : "waiting");
      return snapshot;
    } catch { return null; }
  }

  return { payload, version, status, ready, online, localSaved, recovery, edit, restore, flush, loadServer,
    dirty: status !== "saved", markConflict: () => transition("conflict") };
}
