export { completeQueuedRoomCode, readQueuedRoomCodes, readRoomCodeReceipts, saveQueuedRoomCode,
  type QueuedRoomCode, type RoomCodeReceipt } from "../../public/room-code-outbox.js";

import { LEGACY_CODE_PATTERN, GAME_CODE_PATTERN } from "@/lib/game-code";
import type { LiveRoom } from "@/lib/live-game-room";

const snapshotKey = "madzone:offline-room:";

export function writeOfflineRoom(game: string, player: string, room: LiveRoom | null) {
  try {
    if (room?.phase === "active" && room.stage && !room.stage.riddle && room.deadline) {
      sessionStorage.setItem(`${snapshotKey}${game}`, JSON.stringify({ player, stage: room.stage.position,
        numeric: room.numericCodes, minLength: room.numericCodes ? 3 : 5, length: room.numericCodes ? 7 : 5,
        pattern: room.numericCodes ? GAME_CODE_PATTERN : LEGACY_CODE_PATTERN,
        expiresAt: Date.now() + Date.parse(room.deadline) - room.serverNow }));
    } else {
      sessionStorage.removeItem(`${snapshotKey}${game}`);
    }
  } catch { /* The open room can still use the code queue. */ }
}

export function clearOfflineRoomSessions() {
  try {
    for (let index = sessionStorage.length - 1; index >= 0; index--) {
      const key = sessionStorage.key(index);
      if (key?.startsWith(snapshotKey)) sessionStorage.removeItem(key);
    }
  } catch { /* Session storage may be disabled. */ }
}
