"use client";

import { useEffect, type RefObject } from "react";

const activeDialogs = new Set<HTMLDialogElement>();
let restorePage: (() => void) | undefined;

function freezePage(dialog: HTMLDialogElement) {
  if (!activeDialogs.size) {
    const root = document.documentElement;
    const { scrollX, scrollY } = window;
    const url = location.href;
    root.style.setProperty("--dialog-page-top", `${-scrollY}px`);
    root.dataset.dialogLocked = "";
    restorePage = () => {
      delete root.dataset.dialogLocked;
      root.style.removeProperty("--dialog-page-top");
      if (location.href === url && (window.scrollY !== scrollY || window.scrollX !== scrollX)) {
        window.scrollTo({ left: scrollX, top: scrollY, behavior: "instant" });
      }
    };
  }
  activeDialogs.add(dialog);
  return () => {
    activeDialogs.delete(dialog);
    if (!activeDialogs.size) {
      restorePage?.();
      restorePage = undefined;
    }
  };
}

function atScrollTop(target: Element, dialog: HTMLDialogElement) {
  for (let element: Element | null = target; element; element = element.parentElement) {
    if (element.scrollTop > 1 && /^(auto|scroll)$/.test(getComputedStyle(element).overflowY)) return false;
    if (element === dialog) break;
  }
  return true;
}

type Gesture = { id: number; x: number; y: number; time: number; target: Element; initialOffset: number; captured: boolean };

export function useDialogMotion(ref: RefObject<HTMLDialogElement | null>, breakpoint = "(max-width: 899px)", enabled = true) {
  useEffect(() => {
    const element = ref.current;
    if (!enabled || !element) return;
    const dialog: HTMLDialogElement = element;
    const narrow = matchMedia(breakpoint);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let unlock: (() => void) | undefined;
    let gesture: Gesture | undefined;
    let animation: Animation | undefined;
    let offset = 0;
    let panelHeight = 1;
    let closing = false;
    const busy = () => dialog.getAttribute("aria-busy") === "true" || !!dialog.querySelector('form[aria-busy="true"]');

    function clearMotion() {
      animation?.cancel();
      animation = undefined;
      gesture = undefined;
      closing = false;
      offset = 0;
      dialog.removeAttribute("data-dragging");
      dialog.removeAttribute("data-sheet-settling");
      dialog.style.removeProperty("--sheet-offset");
      dialog.style.removeProperty("--sheet-scrim");
    }

    function sync() {
      if (dialog.open && narrow.matches && dialog.matches(":modal")) {
        unlock ??= freezePage(dialog);
      } else {
        clearMotion();
        unlock?.();
        unlock = undefined;
      }
    }

    function setOffset(distance: number) {
      offset = distance;
      dialog.style.setProperty("--sheet-offset", `${distance}px`);
      dialog.style.setProperty("--sheet-scrim", String(Math.max(0, 1 - distance / panelHeight)));
    }

    function start(id: number, x: number, y: number, target: EventTarget | null, touch: boolean) {
      if (gesture || closing || !narrow.matches || !dialog.open || busy() || !dialog.hasAttribute("data-swipe-sheet") ||
          dialog.hasAttribute("data-confirmation") || !(target instanceof Element) ||
          target.closest("input,select,textarea,[contenteditable=true],video,audio") ||
          (target.closest("[data-tilt-surface]") && !reduced.matches && !document.documentElement.hasAttribute("data-economy")) ||
          (!touch && !target.closest("[data-sheet-grip]"))) return;
      const box = dialog.getBoundingClientRect();
      if (x < box.left || x > box.right || y < box.top || y > box.bottom) return;
      panelHeight = Math.max(1, dialog.offsetHeight);
      if (animation) {
        const displayed = Number.parseFloat(getComputedStyle(dialog).translate.split(" ")[1] ?? "0");
        animation.cancel();
        animation = undefined;
        dialog.removeAttribute("data-sheet-settling");
        setOffset(Number.isFinite(displayed) ? displayed : 0);
      }
      gesture = { id, x, y, target, time: performance.now(), initialOffset: offset, captured: false };
    }

    function move(id: number, x: number, y: number, event: Event) {
      const current = gesture;
      if (current?.id !== id) return;
      const dy = y - current.y;
      const dx = x - current.x;
      if (!current.captured) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 3) return;
        if (Math.abs(dy) <= Math.abs(dx) || (!current.initialOffset && dy < 0) || !atScrollTop(current.target, dialog)) {
          settle(id, true);
          return;
        }
        if (event.type === "touchmove" && !event.cancelable) { settle(id, true); return; }
        current.captured = true;
        dialog.setAttribute("data-dragging", "");
      }
      if (event.cancelable) event.preventDefault();
      setOffset(Math.max(0, current.initialOffset + dy));
    }

    function settle(id: number, cancelled: boolean) {
      const current = gesture;
      if (current?.id !== id) return;
      gesture = undefined;
      if (!current.captured && !current.initialOffset) return;
      const dismiss = !cancelled && !busy() && (offset >= Math.min(92, panelHeight * .34) ||
        (offset >= 48 && performance.now() - current.time < 235));
      closing = dismiss;
      const from = offset;
      const to = dismiss ? panelHeight + 12 : 0;
      dialog.removeAttribute("data-dragging");
      const finish = () => {
        if (dismiss && dialog.open && !busy()) dialog.close();
        clearMotion();
      };
      if (reduced.matches || !dialog.animate) { finish(); return; }
      dialog.setAttribute("data-sheet-settling", "");
      setOffset(to);
      animation = dialog.animate([{ translate: `0 ${from}px` }, { translate: `0 ${to}px` }], {
        duration: dismiss ? 225 : 310, easing: dismiss ? "cubic-bezier(.24,.68,.28,1)" : "cubic-bezier(.16,1,.3,1)",
      });
      void animation.finished.then(finish, () => {});
    }

    const pointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (event.pointerType === "touch" || !event.isPrimary || event.button !== 0 || !(target instanceof Element) ||
          target.closest("button,a,summary")) return;
      start(event.pointerId, event.clientX, event.clientY, target, false);
      if (gesture?.id === event.pointerId) target.setPointerCapture(event.pointerId);
    };
    const pointerMove = (event: PointerEvent) => {
      if (event.pointerType !== "touch") move(event.pointerId, event.clientX, event.clientY, event);
    };
    const pointerEnd = (event: PointerEvent) => {
      if (event.pointerType !== "touch") settle(event.pointerId, event.type !== "pointerup");
    };
    const touchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) {
        if (gesture) settle(gesture.id, true);
        return;
      }
      const touch = event.changedTouches[0];
      if (touch) start(touch.identifier, touch.clientX, touch.clientY, event.target, true);
    };
    const touchMove = (event: TouchEvent) => {
      for (const touch of Array.from(event.changedTouches)) move(touch.identifier, touch.clientX, touch.clientY, event);
    };
    const touchEnd = (event: TouchEvent) => {
      for (const touch of Array.from(event.changedTouches)) settle(touch.identifier, event.type === "touchcancel");
    };
    const observer = new MutationObserver(sync);
    observer.observe(dialog, { attributeFilter: ["open"] });
    narrow.addEventListener("change", sync);
    dialog.addEventListener("pointerdown", pointerDown);
    dialog.addEventListener("pointermove", pointerMove);
    dialog.addEventListener("pointerup", pointerEnd);
    dialog.addEventListener("pointercancel", pointerEnd);
    dialog.addEventListener("lostpointercapture", pointerEnd);
    dialog.addEventListener("touchstart", touchStart, { passive: true });
    dialog.addEventListener("touchmove", touchMove, { passive: false });
    dialog.addEventListener("touchend", touchEnd);
    dialog.addEventListener("touchcancel", touchEnd);
    sync();
    return () => {
      observer.disconnect();
      narrow.removeEventListener("change", sync);
      dialog.removeEventListener("pointerdown", pointerDown);
      dialog.removeEventListener("pointermove", pointerMove);
      dialog.removeEventListener("pointerup", pointerEnd);
      dialog.removeEventListener("pointercancel", pointerEnd);
      dialog.removeEventListener("lostpointercapture", pointerEnd);
      dialog.removeEventListener("touchstart", touchStart);
      dialog.removeEventListener("touchmove", touchMove);
      dialog.removeEventListener("touchend", touchEnd);
      dialog.removeEventListener("touchcancel", touchEnd);
      clearMotion();
      unlock?.();
    };
  }, [ref, breakpoint, enabled]);
}
