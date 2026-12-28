import { DAY, defaults } from "./engine.ts";
import { validate, type Log } from "./session.ts";

// Every page load writes its own record. Older builds shared the bare "auto" key.
export type AutoSave = { key: string; savedAt: number; log: Log };
export type Mark = Pick<AutoSave, "key" | "savedAt">;
export const KEEP = 6;
const PREFIX = "auto";

export function newRun(now = Date.now(), salt = Math.random()) {
  return PREFIX + "/" + now.toString(36) + "-" + salt.toString(36).slice(2, 8);
}
const touched = (log: Log) =>
  log.commands.length > 0 ||
  JSON.stringify(log.config) !== JSON.stringify(defaults);
// An untouched opening world can be rebuilt from its seed, so it is no progress yet.
export function worthKeeping(log: Log) {
  return touched(log) || log.tick >= 5 * DAY;
}
export function continues(old: Log, next: Log) {
  return (
    next.tick >= old.tick &&
    JSON.stringify(next.config) === JSON.stringify(old.config) &&
    JSON.stringify(next.commands.slice(0, old.commands.length)) ===
      JSON.stringify(old.commands)
  );
}
// Another world, or a long rewind, gets its own record instead of erasing the last one.
export function separate(old: Log, next: Log, replaced: boolean) {
  return !continues(old, next) && (replaced || next.tick < old.tick / 2);
}
// A resumed record is replaced only while no other tab has written to it.
export function obsolete(
  records: AutoSave[],
  own: string,
  log: Log,
  resumed?: Mark,
) {
  const others = records.filter((r) => r.key !== own);
  const drop = others.filter(
    (r) =>
      r.key === resumed?.key &&
      r.savedAt === resumed.savedAt &&
      continues(r.log, log),
  );
  // The newest one may be on offer right now. After it, worlds the user changed come first.
  const [newest, ...rest] = others
    .filter((r) => !drop.includes(r))
    .sort((a, b) => b.savedAt - a.savedAt);
  const spare = [
    ...rest.filter((r) => touched(r.log)),
    ...rest.filter((r) => !touched(r.log)),
  ];
  return [...drop, ...(newest ? spare.slice(KEEP - 2) : [])].map((r) => r.key);
}

function transact<T>(
  mode: IDBTransactionMode,
  body: (
    store: IDBObjectStore,
    finish: (value: T) => void,
    guard: (action: () => void) => void,
  ) => void,
) {
  return new Promise<T>((resolve, reject) => {
    const request = indexedDB.open("evoworld", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("worlds");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const tx = request.result.transaction("worlds", mode);
      // Closing now only waits for this transaction.
      request.result.close();
      let result: T;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error);
      const guard = (action: () => void) => {
        try {
          action();
        } catch (error) {
          reject(error);
          tx.abort();
        }
      };
      guard(() => body(tx.objectStore("worlds"), (v) => (result = v), guard));
    };
  });
}
function readAutos(store: IDBObjectStore, then: (list: AutoSave[]) => void) {
  const list: AutoSave[] = [];
  const cursor = store.openCursor(
    IDBKeyRange.bound(PREFIX, PREFIX + "0", false, true),
  );
  cursor.onsuccess = () => {
    const at = cursor.result;
    if (!at) {
      then(list.sort((a, b) => b.savedAt - a.savedAt));
      return;
    }
    const legacy = at.key === PREFIX;
    const log = legacy ? at.value : at.value?.log;
    try {
      validate(log);
      list.push({
        key: String(at.key),
        savedAt: legacy ? 0 : Number(at.value.savedAt) || 0,
        log,
      });
    } catch {
      // Keep unreadable records in storage, but never offer them for replay.
    }
    at.continue();
  };
}
export function autoSaves() {
  return transact<AutoSave[]>("readonly", (store, finish) =>
    readAutos(store, finish),
  );
}
export function keepAuto(key: string, log: Log, resumed?: Mark) {
  return transact<void>("readwrite", (store, _, guard) =>
    readAutos(store, (records) =>
      guard(() => {
        store.put({ log, savedAt: Date.now() }, key);
        for (const old of obsolete(records, key, log, resumed)) store.delete(old);
      }),
    ),
  );
}
export function readSlot(key: string) {
  return transact<Log | undefined>("readonly", (store, finish) => {
    const request = store.get(key);
    request.onsuccess = () => finish(request.result);
  });
}
// Returns false when another tab changed the slot after this list was drawn.
export function saveSlot(key: string, log: Log, seen: Log | undefined) {
  return transact<boolean>("readwrite", (store, finish, guard) => {
    const request = store.get(key);
    request.onsuccess = () =>
      guard(() => {
        const same = JSON.stringify(request.result) === JSON.stringify(seen);
        if (same) store.put(log, key);
        finish(same);
      });
  });
}

export async function showSlots(
  host: HTMLElement,
  onSave: (key: string, seen: Log | undefined) => void,
  onRestore: (log: Log) => void,
) {
  const slots = document.createElement("section");
  slots.innerHTML = "<h3>此裝置的存檔</h3>";
  host.append(slots);
  try {
    for (const n of [1, 2, 3]) {
      const key = "slot" + n;
      const log = await readSlot(key);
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
        if (!log || confirm("確定覆寫位置 " + n + "？")) onSave(key, log);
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
