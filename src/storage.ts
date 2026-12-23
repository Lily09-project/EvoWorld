import type { Log } from "./session.ts";
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("evoworld", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("worlds");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export async function localWorld(
  log?: Log,
  key = "auto",
): Promise<Log | undefined> {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("worlds", log ? "readwrite" : "readonly");
      const store = tx.objectStore("worlds");
      const request = log ? store.put(log, key) : store.get(key);
      tx.oncomplete = () => resolve(log ? undefined : request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function showSlots(
  host: HTMLElement,
  onSave: (key: string) => void,
  onRestore: (log: Log) => void,
) {
  const slots = document.createElement("section");
  slots.innerHTML = "<h3>此裝置的存檔</h3>";
  host.append(slots);
  try {
    for (const n of [1, 2, 3]) {
      const key = "slot" + n;
      const log = await localWorld(undefined, key);
      const title = document.createElement("p");
      title.textContent =
        "位置 " +
        n +
        (log
          ? " · 種子 " + log.config.seed + " · " + log.tick + " 步"
          : " · 空白");
      const save = document.createElement("button");
      save.dataset.slot = key;
      save.textContent = log ? "覆寫" : "儲存";
      save.onclick = () => {
        if (!log || confirm("確定覆寫位置 " + n + "？")) onSave(key);
      };
      slots.append(title, save);
      if (log) {
        const load = document.createElement("button");
        load.dataset.restore = key;
        load.textContent = "讀取";
        load.onclick = () => onRestore(log);
        slots.append(load);
      }
    }
  } catch {
    slots.textContent = "無法讀取此裝置的存檔，仍可使用 JSON 匯入匯出。";
  }
}
