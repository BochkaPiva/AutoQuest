import { readQueuedRoomCodes, saveQueuedRoomCode } from "/room-code-outbox.js";

const game = /^\/games\/([\da-f-]{36})\/room\/?$/i.exec(location.pathname)?.[1];
const status = document.querySelector("#status");
const form = document.querySelector("#code-form");
const input = document.querySelector("#code");
let room;
let saving = false;
try { document.documentElement.dataset.theme = localStorage.getItem("madzone-theme") ?? "dark"; } catch {}
try { room = JSON.parse(sessionStorage.getItem(`madzone:offline-room:${game}`) ?? "null"); }
catch { room = null; }

async function restoreRoom() {
  if (saving || !navigator.onLine || document.hidden) return;
  try {
    const response = await fetch(location.href, { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(3500) });
    if (response.ok && !saving) location.reload();
  } catch { /* Wait for the next connection check. */ }
}

document.querySelector("#retry").addEventListener("click", () => { if (!saving) location.reload(); });
window.addEventListener("online", restoreRoom);
window.setInterval(restoreRoom, 6000);

if (game && room?.player && typeof room.pattern === "string" && Number.isInteger(room.stage) && Number.isInteger(room.length)
  && room.length > 0 && room.length <= 64 && room.expiresAt > Date.now()) {
  const { player, stage, length } = room;
  document.querySelector("#stage").textContent = String(stage);
  input.maxLength = length;
  input.pattern = room.pattern;
  const draftKey = `madzone-code:${game}:${player}:${stage}`;
  try { input.value = sessionStorage.getItem(draftKey) ?? ""; } catch {}
  input.addEventListener("input", () => {
    try { sessionStorage.setItem(draftKey, input.value); } catch {}
  });
  form.hidden = false;
  status.textContent = "Сохраняй коды открытого этапа. Отправим их, когда вернётся связь.";
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (Date.now() >= room.expiresAt) {
      status.textContent = "Время этапа нужно уточнить через сервер. Уже сохранённые коды остались в очереди.";
      return;
    }
    const code = input.value.trim().toUpperCase();
    if (code.length !== length) {
      status.textContent = `Введи ${length} символов кода.`;
      return;
    }
    const button = form.querySelector("button");
    button.disabled = true;
    saving = true;
    try {
      await saveQueuedRoomCode({ game, player, stage, code, queuedAt: Date.now() });
      input.value = "";
      try { sessionStorage.removeItem(draftKey); } catch {}
      const pending = await readQueuedRoomCodes(game, player).catch(() => []);
      status.textContent = pending.length ? `Ждут проверки: ${pending.length}. Проверим, когда вернётся связь.` : "Код сохранён. Ждёт проверки.";
    } catch { status.textContent = "Не удалось сохранить код. Он остался в поле ввода."; }
    finally { button.disabled = false; saving = false; }
  });
}
