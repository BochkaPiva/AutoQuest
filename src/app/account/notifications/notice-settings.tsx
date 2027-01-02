"use client";

import { SuccessToast } from "@/components/success-toast";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { useState } from "react";
import type { NoticeChannel, NoticePreferences } from "@/lib/command-notifications";

function pushAvailability() {
  const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  if (appleMobile && !matchMedia("(display-mode: standalone)").matches) return "home";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  return Notification.permission === "denied" ? "denied" : "ready";
}

async function openPushWorker() {
  const registration = await navigator.serviceWorker.register("/room-offline-worker.js", { scope: "/games/", updateViaCache: "none" });
  if (registration.active) return registration;
  const worker = registration.installing ?? registration.waiting;
  if (!worker) throw new Error("worker");
  await new Promise<void>((resolve, reject) => {
    function finish() {
      if (worker?.state === "activated") complete(resolve);
      if (worker?.state === "redundant") complete(() => reject(new Error("worker")));
    }
    function complete(callback: () => void) {
      window.clearTimeout(timeout);
      worker?.removeEventListener("statechange", finish);
      callback();
    }
    const timeout = window.setTimeout(() => complete(() => reject(new Error("worker timeout"))), 4500);
    worker.addEventListener("statechange", finish);
    finish();
  });
  return registration;
}

const pushErrors = {
  home: "Добавь MADZONE на экран «Домой» и открой оттуда, чтобы включить push.",
  unsupported: "В этом браузере push недоступны.",
  denied: "Разреши уведомления MADZONE в настройках устройства.",
  ready: "Уведомления не включились. Проверь разрешение в браузере.",
};

export function NoticeSettings({ initial, publicKey, telegramAvailable, player }: {
  initial: NoticePreferences; publicKey: string | null; telegramAvailable: boolean; player: string;
}) {
  const router = useRouter();
  const [preferences, setPreferences] = useState(initial);
  const [pending, setPending] = useState<NoticeChannel>();
  const [feedback, setFeedback] = useState("");

  async function save(channel: NoticeChannel, enabled: boolean) {
    if (pending) return;
    setPending(channel);
    setFeedback("");
    try {
      let subscription: PushSubscription | undefined;
      if (channel === "push" && enabled && publicKey) {
        const availability = pushAvailability();
        if (availability !== "ready") { setFeedback(pushErrors[availability]); return; }
        if (await Notification.requestPermission() !== "granted") { setFeedback(pushErrors[pushAvailability()]); return; }
        const registration = await openPushWorker();
        subscription = await registration.pushManager.getSubscription()
          ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
      }
      const response = await fetch("/api/notifications/settings", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel, enabled, expectedPlayer: player, subscription: subscription?.toJSON() }),
        signal: AbortSignal.timeout(6500) });
      if (!response.ok) throw new Error("preferences");
      setPreferences(current => ({ ...current, [channel]: enabled }));
      setFeedback("Настройка сохранена.");
      if (channel === "editorial" || channel === "telegram") router.refresh();
    } catch { setFeedback("Настройка не сохранилась. Проверь связь и повтори."); }
    finally { setPending(undefined); }
  }

  return <section className="player-panel notice-settings" id="notice-settings" aria-labelledby="notice-settings-title">
    <h2 id="notice-settings-title" aria-label="Настройки уведомлений">Каналы доставки</h2>
    <div className="notice-options">
      <label className="notice-option">Анонсы города и платформы
        <input type="checkbox" role="switch" checked={preferences.editorial} disabled={Boolean(pending)}
          onChange={event => void save("editorial", event.currentTarget.checked)} />
      </label>
      <label className="notice-option">Push на этом устройстве
        <input type="checkbox" role="switch" checked={preferences.push} aria-describedby={preferences.push ? undefined : "push-hint"}
          disabled={Boolean(pending) || !preferences.push && !publicKey}
          onChange={event => void save("push", event.currentTarget.checked)} />
      </label>
      {!preferences.push && <p className="notice-hint" id="push-hint">{!publicKey ? "Push пока недоступен."
        : "Включи Push на каждом устройстве. На iPhone открой MADZONE с экрана «Домой»."}</p>}
      <div className="notice-telegram-option">
        <label className="notice-option">ШУМ в Telegram
          <input type="checkbox" role="switch" checked={preferences.telegram} aria-describedby={preferences.telegram ? undefined : "telegram-hint"} disabled={Boolean(pending) ||
            !preferences.telegram && (!telegramAvailable || !preferences.telegramConnected)}
            onChange={event => void save("telegram", event.currentTarget.checked)} />
        </label>
        {!preferences.telegram && <p className="notice-hint" id="telegram-hint">{!telegramAvailable ? "Доставка в Telegram пока недоступна."
          : !preferences.telegramConnected ? "Подключи ШУМа и вернись сюда, чтобы включить уведомления."
          : "ШУМ подключён. Включи переключатель, чтобы получать уведомления."}</p>}
        <Link href="/account/shum" className="player-text-action notice-telegram-link">
          {preferences.telegramConnected ? "Управлять подключением ШУМа" : telegramAvailable ? "Подключить ШУМа" : "ШУМ и Telegram"}
          <ChevronRight aria-hidden="true" />
        </Link>
      </div>
    </div>
    {feedback === "Настройка сохранена." ? <SuccessToast message={feedback} /> :
      feedback && <p role="status">{feedback}</p>}
    <details className="mz-explainer">
      <summary>Какие сообщения придут?</summary>
      <p>Решения по твоим играм всегда остаются в ленте. Включи Push или ШУМа, чтобы получить их и там.
        События текущей игры настраиваются в игровой комнате.</p>
    </details>
  </section>;
}
