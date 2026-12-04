let database;
function openDatabase() {
  if (!database) database = new Promise((resolve, reject) => {
    const request = indexedDB.open("hub-cafe-v1", 1);
    request.onupgradeneeded = () => { request.result.createObjectStore("accounts", { keyPath: "id" }); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { database = null; reject(request.error); };
  });
  return database;
}
async function transact(mode, operation) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("accounts", mode);
    const request = operation(transaction.objectStore("accounts"));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = transaction.onabort = () => reject(transaction.error || new Error("카페 저장에 실패했습니다."));
  });
}
// Local-first storage in IndexedDB (never localStorage: it fills up).
export const localCafeStorage = {
  read: (id) => transact("readonly", (store) => store.get(id)),
  write: (id, value) => transact("readwrite", (store) => store.put({ ...value, id })),
};
const queues = new Map();
export function cafeLock(id, action) {
  if (globalThis.navigator?.locks) return navigator.locks.request(`hub-cafe:${id}`, action);
  const next = (queues.get(id) || Promise.resolve()).catch(() => {}).then(action);
  queues.set(id, next);
  return next;
}
