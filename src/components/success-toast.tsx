"use client";

import { Check } from "lucide-react";
import { useEffect, useRef } from "react";
import styles from "./success-toast.module.css";

let current: (() => void) | undefined;

// Keep the live region inside its originating dialog. Native popovers put it
// above the modal without moving focus or changing the layout of the form.
export function SuccessToast({ message, event, consume, onDismiss }: {
  message: string;
  event?: object;
  consume?: "saved" | "card" | "password" | "telegram" | "status";
  onDismiss?: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  const handled = useRef(false);
  const finish = useRef(onDismiss);
  useEffect(() => { finish.current = onDismiss; }, [onDismiss]);
  useEffect(() => {
    const node = box.current;
    const text = label.current;
    if (!node || !text || !message) return;
    if (consume && !handled.current) {
      const url = new URL(location.href);
      if (!url.searchParams.has(consume)) return;
      url.searchParams.delete(consume);
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
      handled.current = true;
    }

    current?.();
    current = hide;
    node.hidden = false;
    node.showPopover?.();
    text.textContent = message;
    const duration = Math.min(4600, Math.max(2400, 900 + message.length * 52));
    const timer = window.setTimeout(() => {
      hide();
      finish.current?.();
    }, duration);
    const fade = window.setTimeout(() => { node.dataset.leaving = ""; }, duration - 180);

    function hide() {
      clearTimeout(timer);
      clearTimeout(fade);
      if (current === hide) current = undefined;
      if (!node || !text) return;
      if (node.isConnected) node.hidePopover?.();
      node.hidden = true;
      delete node.dataset.leaving;
      text.textContent = "";
    }
    window.addEventListener("pagehide", hide);
    return () => {
      window.removeEventListener("pagehide", hide);
      hide();
    };
  }, [message, event, consume]);

  return <div ref={box} className={styles.toast} hidden popover="manual" role="status" aria-atomic="true">
    <Check aria-hidden="true" size={18} strokeWidth={2.6} /><span ref={label} />
  </div>;
}
