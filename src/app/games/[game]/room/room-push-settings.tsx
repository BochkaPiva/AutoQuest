"use client";

import { useEffect, useRef, useState } from "react";

type PushState = "loading" | "ready" | "blocked" | "home-screen" | "unsupported";

export function RoomPushSettings({ publicKey, initialEnabled, endpoint, player, offline }: {
  publicKey: string | null; initialEnabled: boolean; endpoint: string; player: string; offline: boolean;
}) {
  const [state, setState] = useState<PushState>("loading");
  const [enabled, setEnabled] = useState(initialEnabled);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const worker = useRef<ServiceWorkerRegistration | null>(null);

  useEffect(() => {
    let active = true;
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (ios && !matchMedia("(display-mode: standalone)").matches) {
      queueMicrotask(() => { if (active) setState("home-screen"); });
    } else if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      queueMicrotask(() => { if (active) setState("unsupported"); });
    } else {
      void navigator.serviceWorker.register("/room-offline-worker.js", { scope: "/games/", updateViaCache: "none" })
        .then(async () => {
          const registration = await navigator.serviceWorker.ready;
          if (!active) return;
          worker.current = registration;
          setState(Notification.permission === "denied" ? "blocked" : "ready");
        }).catch(() => { if (active) setState("unsupported"); });
    }
    return () => { active = false; };
  }, []);

  async function save(nextEnabled: boolean) {
    if (pending || offline || (nextEnabled && (!publicKey || !worker.current))) return;
    setPending(true);
    setError("");
    const send = (body: object) => fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, expectedPlayer: player }), signal: AbortSignal.timeout(6500) });
    try {
      const subscription = nextEnabled && worker.current && publicKey
        ? await worker.current.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey }) : null;
      if (nextEnabled && !(await send({ action: "push_device" })).ok) throw new Error("device");
      const response = await send({ action: "push_preference", enabled: nextEnabled, subscription: subscription?.toJSON() });
      if (!response.ok) throw new Error("save");
      setEnabled(nextEnabled);
    } catch {
      if ("Notification" in window && Notification.permission === "denied") setState("blocked");
      else setError("Настройка push не сохранилась. Проверь связь и повтори.");
    } finally { setPending(false); }
  }

  const unavailable = state === "blocked" ? "Разреши уведомления MADZONE в настройках устройства."
    : state === "home-screen" ? "На iPhone и iPad добавь MADZONE на экран «Домой» и открой оттуда."
      : state === "unsupported" ? "В этом браузере push недоступны." : "";
  return <>
    <label><input type="checkbox" checked={enabled} disabled={pending || offline ||
      (!enabled && (state !== "ready" || !publicKey))} onChange={() => void save(!enabled)} />Push на этом устройстве</label>
    {unavailable && <p className="form-note" role="status">{unavailable}</p>}
    {error && <p className="form-note error" role="status">{error}</p>}
  </>;
}
