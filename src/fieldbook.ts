import { historyOf } from "./archive.ts";
import { trendView } from "./pairTrend.ts";
import { DAY } from "./engine.ts";
import { describe } from "./rhythm.ts";
import type { Wild } from "./wild.ts";
type Slot = { id: number; version: number; picture: string; data: Wild };
export function compareDays(a: Wild, b: Wild) {
  const right = new Map(b.life.trend.map((r) => [r.day, r]));
  return a.life.trend.flatMap((r) => {
    const other = right.get(r.day);
    if (!other) return [];
    return [
      {
        day: r.day,
        sun: [r.sun, other.sun],
        moon: [r.moon, other.moon],
        total: [r.sun + r.moon, other.sun + other.moon],
      },
    ];
  });
}
type PairDays = ReturnType<typeof compareDays>;
export function shiftRange(
  start: number,
  end: number,
  count: number,
  direction: number,
) {
  const size = end - start + 1;
  const first = Math.max(0, Math.min(count - size, start + direction * size));
  return [first, first + size - 1];
}
export function summarizeRange(rows: PairDays) {
  if (!rows.length) return [];
  return [0, 1].map((i) => {
    const peak = rows.reduce((p, r) => (r.total[i] > p.total[i] ? r : p));
    return {
      change: rows.at(-1)!.total[i] - rows[0].total[i],
      peak: peak.total[i],
      day: peak.day,
    };
  });
}
export function rangeCsv(rows: PairDays, ids: number[]) {
  const header =
    "觀測日,左槽,右槽,左日行,右日行,左夜行,右夜行,左總數,右總數,總數差值";
  return (
    "\uFEFF" +
    [
      header,
      ...rows.map((r) =>
        [
          r.day,
          ...ids,
          ...r.sun,
          ...r.moon,
          ...r.total,
          r.total[1] - r.total[0],
        ].join(","),
      ),
    ].join("\r\n")
  );
}
function comparison(slots: Slot[]) {
  const box = document.createElement("section");
  box.id = "compareSaves";
  box.innerHTML = `<h3>遠征存檔比較</h3><div><label>左側存檔<select></select></label><label>右側存檔<select></select></label></div>
 <p class="conditions"></p><label>共同觀測日 <input type="range" min="0" step="1"></label>
 <output></output><table><caption>每日族群數，差值為右減左</caption><thead><tr><th>族群</th><th>左</th><th>右</th><th>差值</th></tr></thead><tbody></tbody></table>`;
  const selects = [...box.querySelectorAll("select")],
    slider = box.querySelector("input")!;
  const tools = document.createElement("nav");
  tools.className = "rangeTools";
  tools.setAttribute("aria-label", "共同觀測區間");
  tools.innerHTML =
    "<button>最近 7 筆</button><button>最近 30 筆</button><button>全部日期</button><button>前一段</button><button>後一段</button><button>交換左右槽</button>";
  const [week, month, full, previous, next, swap] =
    tools.querySelectorAll("button");
  box.querySelector("table")!.before(tools);
  const range = document.createElement("section");
  range.className = "saveRange";
  range.innerHTML = `<h4>區間觀察</h4><label>起始觀測日<input type="range" min="0" step="1" value="0"></label>
  <p aria-live="polite"></p><div><span></span><span></span></div>
  <small>以共同觀測日為終點。高峰取區間內最早達到最高總數的日期。</small>
  <button>下載區間 CSV</button>`;
  box.append(range);
  const trend = trendView();
  box.append(trend.section);
  const start = range.querySelector("input")!;
  function render(keep = false) {
    const from = Number(start.value),
      to = Number(slider.value);
    const [a, b] = selects.map((el) => slots[el.selectedIndex].data);
    const rows = compareDays(a, b);
    range.hidden = !rows.length;
    tools.hidden = !rows.length;
    trend.section.hidden = !rows.length;
    box.querySelector("table")!.hidden = !rows.length;
    if (!rows.length) {
      slider.disabled = true;
      slider.oninput = null;
      box.querySelector(".conditions")!.textContent =
        "沒有共同觀測日，請選擇其他存檔。";
      box.querySelector("output")!.textContent = "";
      return;
    }
    box.querySelector(".conditions")!.textContent =
      a.world.config.seed !== b.world.config.seed || a.hard !== b.hard
        ? "種子或模式不同，僅供參考。"
        : "種子及模式相同，操作與災害仍可能不同。";
    slider.max = String(rows.length - 1);
    slider.value = keep ? String(to) : slider.max;
    slider.disabled = rows.length === 1;
    start.value = keep ? String(from) : "0";
    const show = () => {
      const row = rows[Number(slider.value)];
      start.max = slider.value;
      start.disabled = slider.value === "0";
      previous.disabled = +start.value === 0;
      next.disabled = +slider.value === rows.length - 1;
      const subset = rows.slice(Number(start.value), Number(slider.value) + 1);
      range.querySelector("p")!.textContent =
        "第 " +
        subset[0].day +
        "～" +
        row.day +
        " 天 · " +
        subset.length +
        " 筆";
      const stats = summarizeRange(subset);
      trend.update(
        subset,
        selects.map((el) => Number(el.value)),
      );
      range.querySelectorAll("span").forEach((node, i) => {
        const { change, peak, day } = stats[i];
        node.textContent =
          (i ? "右" : "左") +
          "側淨變化\n" +
          (change > 0 ? "+" : "") +
          change +
          " 隻\n高峰 " +
          peak +
          " 隻\n第 " +
          day +
          " 天";
      });
      range.querySelector("button")!.onclick = () => {
        const link = document.createElement("a");
        const ids = selects.map((v) => Number(v.value));
        link.href = URL.createObjectURL(
          new Blob([rangeCsv(subset, ids)], { type: "text/csv;charset=utf-8" }),
        );
        link.download =
          "EvoWorld-" +
          ids.join("-") +
          "-days-" +
          subset[0].day +
          "-" +
          row.day +
          ".csv";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 2000);
      };
      box.querySelector("output")!.textContent = "第 " + row.day + " 天";
      const body = box.querySelector("tbody")!;
      body.replaceChildren();
      [row.total, row.sun, row.moon].forEach(([l, r], i) => {
        const tr = body.insertRow(),
          head = document.createElement("th");
        head.scope = "row";
        head.textContent = ["全部", "日行", "夜行"][i];
        tr.append(head);
        for (const v of [l, r, (r > l ? "+" : "") + (r - l)])
          tr.insertCell().textContent = String(v);
      });
    };
    slider.oninput = show;
    start.oninput = show;
    function setRange([first, last]: number[]) {
      slider.value = String(last);
      start.max = slider.value;
      start.value = String(first);
      show();
    }
    for (const [button, n] of [
      [week, 7],
      [month, 30],
      [full, rows.length],
    ] as const)
      button.onclick = () =>
        setRange([Math.max(0, rows.length - n), rows.length - 1]);
    previous.onclick = () =>
      setRange(shiftRange(+start.value, +slider.value, rows.length, -1));
    next.onclick = () =>
      setRange(shiftRange(+start.value, +slider.value, rows.length, 1));
    swap.onclick = () => {
      const [left, right] = selects;
      const prior = left.selectedIndex;
      left.selectedIndex = right.selectedIndex;
      right.selectedIndex = prior;
      for (const select of selects)
        select.dataset.prior = String(select.selectedIndex);
      render(true);
    };
    show();
  }
  selects.forEach((el, index) => {
    for (const { id, data } of slots)
      el.add(
        new Option(
          "槽 " + id + " · " + (data.hard ? "極限" : "沙盒"),
          String(id),
        ),
      );
    el.selectedIndex = index;
    el.onchange = () => {
      const other = selects[1 - index];
      if (other.value === el.value)
        other.selectedIndex = Number(el.dataset.prior);
      for (const select of selects)
        select.dataset.prior = String(select.selectedIndex);
      render();
    };
    el.dataset.prior = String(index);
  });
  render();
  return box;
}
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
      const comparable = slots.filter(
        (slot) => slot.version === 1 && slot.data.life?.trend?.length,
      );
      if (comparable.length >= 2) shelf.append(comparison(comparable));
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
