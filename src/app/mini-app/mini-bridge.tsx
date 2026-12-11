"use client";

import Image from "next/image";
import Script from "next/script";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { isGameId } from "@/lib/game-registration";
import { telegramBotUrl } from "@/lib/telegram";

type Bridge = {
  initData: string;
  colorScheme?: "dark" | "light";
  ready(): void;
  expand(): void;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
  onEvent?(name: "themeChanged", handler: () => void): void;
  offEvent?(name: "themeChanged", handler: () => void): void;
  BackButton?: { show(): void; hide(): void; onClick(handler: () => void): void; offClick(handler: () => void): void };
};

function telegramBridge() {
  return (window as Window & { Telegram?: { WebApp: Bridge } }).Telegram?.WebApp;
}

type State = "loading" | "browser" | "expired" | "unlinked" | "unavailable";

export function MiniBridge({ children }: { children: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [theme, setTheme] = useState<"dark" | "light">();
  const [state, setState] = useState<State>("loading");
  const request = useRef<AbortController | null>(null);
  const launching = path === "/mini-app";

  const connect = useCallback(async () => {
    if (request.current) return;
    const bridge = telegramBridge();
    if (!bridge?.initData) { setState("browser"); return; }
    const controller = new AbortController();
    request.current = controller;
    setState("loading");
    try {
      const response = await fetch("/api/telegram/mini-session", {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(9000)]),
        cache: "no-store",
        body: bridge.initData,
      });
      if (controller.signal.aborted) return;
      const body = await response.json() as { game?: unknown; error?: string };
      if (response.ok) router.replace(isGameId(body.game) ? `/mini-app/games/${body.game}` : "/mini-app/games");
      else setState(body.error === "unlinked" || body.error === "expired" ? body.error : "unavailable");
    } catch {
      if (!controller.signal.aborted) setState("unavailable");
    } finally {
      if (request.current === controller) request.current = null;
    }
  }, [router]);

  const syncTheme = useCallback(() => {
    const bridge = telegramBridge();
    if (!bridge?.initData) return;
    const color = bridge.colorScheme === "light" ? "light" : "dark";
    setTheme(color);
    const background = color === "light" ? "#f4f5f7" : "#0c0d0f";
    bridge.setHeaderColor?.(background);
    bridge.setBackgroundColor?.(background);
  }, []);

  const [sdkReady, setSdkReady] = useState(false);
  useEffect(() => {
    const bridge = sdkReady ? telegramBridge() : undefined;
    if (!bridge?.initData) return;
    bridge.onEvent?.("themeChanged", syncTheme);
    const back = () => router.replace("/mini-app/games");
    if (path.startsWith("/mini-app/games/")) {
      bridge.BackButton?.show();
      bridge.BackButton?.onClick(back);
    } else bridge.BackButton?.hide();
    return () => {
      bridge.offEvent?.("themeChanged", syncTheme);
      bridge.BackButton?.offClick(back);
      bridge.BackButton?.hide();
    };
  }, [path, router, sdkReady, syncTheme]);

  useEffect(() => {
    if (!launching) return;
    const frame = requestAnimationFrame(() => { if (sdkReady) void connect(); });
    const fallback = window.setTimeout(() => { if (!sdkReady) setState("unavailable"); }, 7000);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(fallback);
      request.current?.abort();
      request.current = null;
    };
  }, [connect, launching, sdkReady]);

  return <div className="mini-app-surface" data-mini-theme={theme}>
    <Script src="https://telegram.org/js/telegram-web-app.js?65"
      strategy="afterInteractive" onReady={() => {
        const bridge = telegramBridge();
        if (bridge?.initData) {
          bridge.ready();
          bridge.expand();
          syncTheme();
        }
        setSdkReady(true);
      }}
      onError={() => setState("unavailable")} />
    {launching && state === "loading" ? <main id="main" className="mini-splash">
      <span className="mini-splash-mark" aria-hidden="true" />
      <span className="visually-hidden" role="status">Загружаем игры MADZONE…</span>
    </main> : launching ? <main id="main" className="mini-frame mini-launch">
      <Image src="/brand/lockup.webp" className="mini-logo" width={151} height={34} priority alt="MADZONE" />
      <section className="mini-launch-message">
        <Image src="/images/shum.webp" width={118} height={95} alt="" priority />
        <div><h1>{state === "unlinked" ? "Подключи ШУМа" : state === "browser"
          ? "Открой игру в Telegram" : state === "expired" ? "Открой заново" : "Связь прервалась"}</h1>
          <p role="status">{state === "unlinked" ? "Подключи этот Telegram в профиле MADZONE и снова открой афишу из бота."
              : state === "browser" ? "Афиша и игровая комната доступны из меню ШУМа."
                : state === "expired" ? "Данные входа устарели. Закрой этот экран и открой афишу из чата с ШУМом."
                  : "Попробуй подключиться ещё раз."}</p></div>
      </section>
      {state === "unlinked" ? <a href="/account/shum" target="_blank" rel="noopener noreferrer" className="button primary">Подключить в профиле</a>
        : state === "browser" ? <a href={telegramBotUrl} className="button primary">Открыть ШУМа</a>
          : state === "unavailable" ? <button className="button primary" type="button" onClick={() => {
            if (sdkReady) void connect();
            else window.location.reload();
          }}>Повторить</button> : null}
      <a className="mini-alt-link" href="/games" target="_blank" rel="noopener noreferrer">Открыть сайт MADZONE</a>
    </main> : children}
  </div>;
}
