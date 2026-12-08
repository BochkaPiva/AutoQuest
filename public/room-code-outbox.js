/** @typedef {{ game: string, player: string, stage: number, code: string, queuedAt: number }} QueuedRoomCode */

const database = "madzone-live-room";
const storeName = "codes";

/** @returns {Promise<IDBDatabase>} */
function openOutbox() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(database, 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(storeName, { keyPath: ["game", "player", "stage", "code"] });
      store.createIndex("room", ["game", "player"]);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** @template T
 * @param {IDBTransactionMode} mode
 * @param {(store: IDBObjectStore) => IDBRequest<T>} operation
 * @returns {Promise<T>}
 */
async function transact(mode, operation) {
  const db = await openOutbox();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, mode);
      const request = operation(transaction.objectStore(storeName));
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

/** @param {QueuedRoomCode} entry */
export async function removeQueuedRoomCode({ game, player, stage, code }) {
  await transact("readwrite", store => store.delete([game, player, stage, code]));
}
