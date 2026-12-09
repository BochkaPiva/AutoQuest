/** @typedef {{ game: string, player: string, stage: number, code: string, queuedAt: number }} QueuedRoomCode */
/** @typedef {QueuedRoomCode & { result: string }} RoomCodeReceipt */

const database = "madzone-live-room";
const storeName = "codes";
const receiptsName = "receipts";
const roomCodeKey = ["game", "player", "stage", "code"];

/** @returns {Promise<IDBDatabase>} */
function openOutbox() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(database, 2);
    request.onupgradeneeded = event => {
      if (event.oldVersion < 1) {
        request.result.createObjectStore(storeName, { keyPath: roomCodeKey }).createIndex("room", ["game", "player"]);
      }
      request.result.createObjectStore(receiptsName, { keyPath: roomCodeKey }).createIndex("room", ["game", "player"]);
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  });
}

/** @template T
 * @param {IDBTransactionMode} mode
 * @param {(store: IDBObjectStore) => IDBRequest<T>} operation
 * @param {string} [table]
 * @returns {Promise<T>}
 */
async function transact(mode, operation, table = storeName) {
  const db = await openOutbox();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(table, mode);
      const request = operation(transaction.objectStore(table));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error ?? request.error);
    });
  } finally {
    db.close();
  }
}

/** @param {QueuedRoomCode} entry */
export async function saveQueuedRoomCode(entry) {
  try {
    await transact("readwrite", store => store.add(entry));
  } catch (error) {
    if (!(error instanceof DOMException) || error.name !== "ConstraintError") throw error;
  }
}

/** @param {string} game
 * @param {string} player
 * @returns {Promise<QueuedRoomCode[]>}
 */
export async function readQueuedRoomCodes(game, player) {
  const codes = await transact("readonly", store => store.index("room").getAll([game, player]));
  return codes.sort((first, second) => first.queuedAt - second.queuedAt);
}

/**
 * @param {string} game
 * @param {string} player
 * @returns {Promise<RoomCodeReceipt[]>}
 */
export async function readRoomCodeReceipts(game, player) {
  const receipts = await transact("readonly", store => store.index("room").getAll([game, player]), receiptsName);
  return receipts.sort((first, second) => first.queuedAt - second.queuedAt);
}

/**
 * @param {QueuedRoomCode} entry
 * @param {string?} result
 */
export async function completeQueuedRoomCode(entry, result) {
  const db = await openOutbox();
  try {
    await new Promise((resolve, reject) => {
      const transaction = db.transaction([storeName, receiptsName], "readwrite");
      const outbox = transaction.objectStore(storeName);
      const key = [entry.game, entry.player, entry.stage, entry.code];
      const queued = outbox.get(key);
      queued.onsuccess = () => {
        if (queued.result?.queuedAt !== entry.queuedAt) return;
        if (result !== null) transaction.objectStore(receiptsName).put({ ...entry, result });
        outbox.delete(key);
      };
      transaction.oncomplete = () => resolve(undefined);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally { db.close(); }
}
