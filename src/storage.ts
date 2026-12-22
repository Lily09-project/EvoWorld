import type { Log } from "./session.ts";
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("evoworld", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("worlds");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export async function localWorld(log?: Log): Promise<Log | undefined> {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("worlds", log ? "readwrite" : "readonly");
      const store = tx.objectStore("worlds");
      const request = log ? store.put(log, "auto") : store.get("auto");
      tx.oncomplete = () => resolve(log ? undefined : request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
