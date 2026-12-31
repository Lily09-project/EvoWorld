import { historyOf } from "./archive.ts";
import { DAY } from "./engine.ts";
import { describe } from "./rhythm.ts";
import type { Wild } from "./wild.ts";
type Slot = { id: number; version: number; picture: string; data: Wild };
function access(mode: "list" | "save" | "delete", id = 0, value?: Slot) {
  return new Promise<Slot[]>((resolve, reject) => {
    const req = indexedDB.open("evoworld-fieldbook", 1);
    req.onupgradeneeded = () =>
      req.result.createObjectStore("slots", { keyPath: "id" });
    req.onerror = reject;
    req.onsuccess = () => {
      const db = req.result,
        tx = db.transaction(
          "slots",
          mode === "list" ? "readonly" : "readwrite",
        ),
        store = tx.objectStore("slots");
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
      if (mode === "save") store.put(value);
      if (mode === "delete") store.delete(id);
      const all = store.getAll();
      tx.oncomplete = () => {
        db.close();
        resolve(all.result);
      };
    };
  });
}
export function library(
  root: Element,
  get: () => Wild,
  load: (s: Wild) => void,
  canvas: HTMLCanvasElement,
) {
  const shelf = root.querySelector("#slots")!,
    msg = root.querySelector("#fileMsg")!;
  async function show(mode: "list" | "save" | "delete", id = 0) {
    try {
      const thumb = document.createElement("canvas");
      thumb.width = 192;
      thumb.height = 120;
      thumb.getContext("2d")!.drawImage(canvas, 0, 0, 192, 120);
      const slots = await access(
        mode,
        id,
        mode === "save"
          ? { id, version: 1, data: get(), picture: thumb.toDataURL() }
          : undefined,
      );
      shelf.replaceChildren();
      for (let n = 1; n <= 3; n++) {
        const row = document.createElement("div"),
          entry = slots.find((v) => v.id === n);
        const label = document.createElement("strong");
        label.textContent =
          "存檔 " +
          n +
          (entry
            ? " · " + (entry.data.world.tick / DAY).toFixed(1) + " 天"
            : " · 空白");
        row.append(label);
        function button(text: string, fn: () => void) {
          const b = document.createElement("button");
          b.textContent = text;
          b.onclick = fn;
          row.append(b);
        }
        button("儲存", () => {
          if (!entry || confirm("覆寫存檔 " + n + "？")) void show("save", n);
        });
        if (entry) {
          const img = new Image();
          img.src = entry.picture;
          img.alt = "島嶼縮圖 " + n;
          row.prepend(img);
          button("續玩", () => {
            if (!confirm("載入存檔並取代目前進度？")) return;
            try {
              const s = structuredClone(entry!.data);
              if (
                entry!.version !== 1 ||
                !(s.world.food instanceof Set) ||
                !s.life
              )
                throw Error();
              historyOf(s.world);
              load(s);
              msg.textContent = "已載入存檔 " + n;
            } catch {
              msg.textContent = "無法載入此存檔";
            }
          });
          button("刪除", () => {
            if (confirm("刪除存檔 " + n + "？")) void show("delete", n);
          });
        }
        shelf.append(row);
      }
      msg.textContent =
        mode === "save" ? "已儲存於本機" : mode === "delete" ? "已刪除" : "";
    } catch {
      msg.textContent = "無法存取本機存檔，請檢查瀏覽器權限或空間。";
    }
  }
  void show("list");
}
export function report(s: Wild, root: Element) {
  const chart = root.querySelector<HTMLCanvasElement>("#populationLines")!,
    c = chart.getContext("2d")!;
  const rows = s.life.trend,
    peak = rows.reduce((max, r) => Math.max(max, r.sun, r.moon), 1);
  c.fillStyle = "#102f40";
  c.fillRect(0, 0, 600, 180);
  c.font = "18px sans-serif";
  for (const k of ["sun", "moon"] as const) {
    c.fillStyle = c.strokeStyle = k === "sun" ? "#ffcf7a" : "#71e1e0";
    c.lineWidth = 3;
    c.beginPath();
    c.setLineDash(k === "sun" ? [] : [7, 4]);
    rows.forEach((r, i) =>
      c.lineTo(
        16 + (568 * i) / Math.max(1, rows.length - 1),
        140 - (100 * r[k]) / peak,
      ),
    );
    c.stroke();
    c.fillText(
      (k === "sun" ? "日行種 ━ " : "夜行種 ┄ ") + rows.at(-1)![k],
      k === "sun" ? 18 : 300,
      24,
    );
  }
  c.fillStyle = "white";
  c.fillText("第 0 天", 14, 166);
  c.fillText("每日最高 " + peak, 220, 166);
  c.fillText("第 " + rows.at(-1)!.day + " 天", 456, 166);
  const text = describe(s.world, s.life);
  root.querySelector("#chronicle")!.textContent = text;
  chart.setAttribute("aria-label", text);
}
