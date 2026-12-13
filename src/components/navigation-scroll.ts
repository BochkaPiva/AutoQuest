export function scrollContainer() {
  const content = document.querySelector<HTMLElement>(".app-content");
  return content && getComputedStyle(content).overflowY === "auto" ? content : window;
}

export function restorePosition(position: number) {
  const restore = () => scrollContainer().scrollTo({ top: position, behavior: "instant" });
  const content = document.querySelector(".app-content");
  restore();
  if (!position || !content?.querySelector(".loading-skeleton")) return;
  const observer = new MutationObserver(() => {
    if (content.querySelector(".loading-skeleton")) return;
    restore();
    observer.disconnect();
  });
  observer.observe(content, { childList: true, subtree: true });
  return () => observer.disconnect();
}
