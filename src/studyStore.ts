import {
  check,
  engineVersion,
  jobs,
  metrics,
  type Plan,
  type Row,
} from "./study.ts";

export type RecordSet = { plan: Plan; rows: Row[]; lost?: number };
export const id = (p: Plan) => JSON.stringify([engineVersion, p]);
export const rowKey = (v: Pick<Row, "seed" | "rain" | "mutation">) =>
  [v.seed, v.rain, v.mutation].join("_");
// Damaged rows are dropped so that resuming recomputes only those cells.
export function sound(plan: Plan, rows: unknown): Row[] {
  if (!Array.isArray(rows)) return [];
  const wanted = new Set(jobs(plan).map(rowKey));
  return rows.filter((r) => {
    if (r?.version !== plan.version || !wanted.delete(rowKey(r))) return false;
    return (
      ["n500", "n2000", "nFast", "nSlow", "end", "tick", "partial"].every((k) =>
        Number.isFinite(r[k]),
      ) &&
      Object.keys(metrics).every((k) => r[k] === null || Number.isFinite(r[k]))
    );
  });
}
// Records from another engine stay untouched and can only be exported.
export function recover(stored: unknown): RecordSet | null {
  const x = stored as { engine?: string; plan: Plan; rows: Row[] };
  try {
    if (x.engine !== engineVersion) return null;
    const plan = check(x.plan),
      rows = sound(plan, x.rows);
    return {
      plan,
      rows,
      lost: Array.isArray(x.rows) ? x.rows.length - rows.length : 1,
    };
  } catch {
    return null;
  }
}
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
export type Listing = { records: RecordSet[]; unreadable: unknown[] };
export function listStudies() {
  return transact<Listing>("readonly", (store, finish) => {
    const req = store.getAll();
    req.onsuccess = () => {
      const listing: Listing = { records: [], unreadable: [] };
      for (const stored of req.result) {
        const record = recover(stored);
        if (record) listing.records.push(record);
        else listing.unreadable.push(stored);
      }
      finish(listing);
    };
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
        const stored = read.result?.rows ?? [];
        const old = sound(plan, stored);
        const map = new Map(old.map((r) => [rowKey(r), r]));
        for (const row of rows)
          if (row.version === plan.version && !map.has(rowKey(row)))
            map.set(rowKey(row), row);
        const merged = jobs(plan).flatMap((v) => map.get(rowKey(v)) ?? []);
        if (merged.length > old.length || stored.length !== old.length)
          store.put({ engine: engineVersion, plan, rows: merged }, key);
        finish(merged);
      } catch {
        store.transaction.abort();
      }
    };
  });
}
