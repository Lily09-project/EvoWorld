import { check, engineVersion, jobs, type Plan, type Row } from "./study.ts";

export type RecordSet = { plan: Plan; rows: Row[] };
export const id = (p: Plan) => JSON.stringify([engineVersion, p]);
export const rowKey = (v: Pick<Row, "seed" | "rain" | "mutation">) =>
  [v.seed, v.rain, v.mutation].join("_");
function transact<T>(
  mode: IDBTransactionMode,
  body: (store: IDBObjectStore, finish: (value: T) => void) => void,
) {
  return new Promise<T>((resolve, reject) => {
    const db = indexedDB.open("evoworld-studies", 1);
    db.onupgradeneeded = () => db.result.createObjectStore("records");
    db.onerror = () => reject(db.error);
    db.onsuccess = () => {
      const tx = db.result.transaction("records", mode);
      db.result.close();
      let result: T;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error);
      try {
        body(tx.objectStore("records"), (v) => (result = v));
      } catch (error) {
        reject(error);
        tx.abort();
      }
    };
  });
}
export function listStudies() {
  return transact<RecordSet[]>("readonly", (store, finish) => {
    const req = store.getAll();
    req.onsuccess = () =>
      finish(
        req.result.filter((x) => {
          try {
            return (
              x.engine === engineVersion &&
              check(x.plan) &&
              Array.isArray(x.rows) &&
              x.rows.every((r: Row) => r.version === x.plan.version)
            );
          } catch {
            return false;
          }
        }),
      );
  });
}
export function forget(p: Plan) {
  return transact<void>("readwrite", (store) => store.delete(id(p)));
}
// A single read/write transaction serializes competing tabs. Never replace a completed cell.
export function saveRows(plan: Plan, rows: Row[]) {
  return transact<Row[]>("readwrite", (store, finish) => {
    const key = id(plan),
      read = store.get(key);
    read.onsuccess = () => {
      try {
        const old: Row[] = read.result?.rows ?? [];
        const map = new Map(old.map((r) => [rowKey(r), r]));
        for (const row of rows)
          if (row.version === plan.version && !map.has(rowKey(row)))
            map.set(rowKey(row), row);
        const merged = jobs(plan).flatMap((v) => map.get(rowKey(v)) ?? []);
        if (merged.length > old.length)
          store.put({ engine: engineVersion, plan, rows: merged }, key);
        finish(merged);
      } catch {
        store.transaction.abort();
      }
    };
  });
}
