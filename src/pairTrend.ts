type Day = { day: number; total: number[]; sun: number[]; moon: number[] };
type Metric = "total" | "sun" | "moon";
export function baselineCsv(base: Day, current: Day, ids: number[]) {
  const metrics = ["total", "sun", "moon"] as const;
  const labels = ["全部", "日行", "夜行"];
  return (
    "\uFEFF" +
    [
      "槽位,族群,基準日,觀測日,相隔天數,基準隻數,觀測隻數,增減隻數",
      ...ids.flatMap((id, side) =>
        metrics.map((key, i) =>
          [
            id,
            labels[i],
            base.day,
            current.day,
            Math.abs(current.day - base.day),
            base[key][side],
            current[key][side],
            baselineChange(base, current, key)[side],
          ].join(","),
        ),
      ),
    ].join("\r\n")
  );
}
export function baselineChange(base: Day, current: Day, key: Metric) {
  return current[key].map((count, i) => count - base[key][i]);
}
export function extremes(rows: Day[], metric: Metric) {
  const changes = Array.from({ length: 4 }, () => ({ index: -1, delta: 0 }));
  for (let i = 1; i < rows.length; i++) {
    for (let side = 0; side < 2; side++) {
      const delta = rows[i][metric][side] - rows[i - 1][metric][side];
      const slot = side * 2 + (delta < 0 ? 1 : 0);
      if (Math.abs(delta) > Math.abs(changes[slot].delta))
        changes[slot] = { index: i, delta };
    }
  }
  return changes;
}
export function leadChanges(rows: Day[], metric: Metric) {
  const turns: number[] = [];
  let left = 0,
    right = 0,
    last = 0;
  rows.forEach((row, i) => {
    const [a, b] = row[metric];
    if (a === b) return;
    const side = Math.sign(a - b);
    if (side > 0) left++;
    else right++;
    if (last && last !== side) turns.push(i);
    last = side;
  });
  return { left, right, ties: rows.length - left - right, turns };
}
export function largestGap(rows: Day[], metric: Metric) {
  let best = -1,
    gap = -1;
  rows.forEach((r, i) => {
    const diff = Math.abs(r[metric][0] - r[metric][1]);
    if (diff > gap) {
      best = i;
      gap = diff;
    }
  });
  return best;
}
export function trendView() {
  const section = document.createElement("section");
  section.className = "pairTrend";
  section.innerHTML = `<h4>族群走勢</h4>
 <label>觀察族群<select><option value="total">全部</option><option value="sun">日行</option><option value="moon">夜行</option></select></label>
 <canvas role="img" width="1200" height="680"></canvas>
 <label>圖上觀測日<input type="range" min="0" step="1"></label>
 <p role="status"></p><div class="leadCounts"></div>
 <small>菱形代表領先方交換。平手略過，只比較區間內共同觀測日。</small><br>
 <button>定位最大差距</button> <button>下一次換邊</button> <button>下載圖表 PNG</button>`;
  const counts = section.querySelector(".leadCounts")!;
  const menu = section.querySelector("select")!,
    cursor = section.querySelector("input")!;
  const canvas = section.querySelector("canvas")!,
    c = canvas.getContext("2d")!;
  const [peak, next, download] = section.querySelectorAll("button");
  const pin = document.createElement("div");
  pin.className = "trendPin";
  pin.innerHTML =
    "<button>設為基準日</button><button>互換兩日</button><button>清除基準</button><div role='status'></div><a hidden>下載兩日族群明細 CSV</a>";
  section.querySelector("p")!.after(pin);
  const [mark, swap, clear] = pin.querySelectorAll("button");
  const csv = pin.querySelector("a")!;
  const note = pin.querySelector("div")!;
  let pinned: number | undefined,
    pair = "";
  const jumps = document.createElement("div");
  jumps.className = "trendJumps";
  jumps.innerHTML =
    "<h4>相鄰觀測變化</h4><small>按下跳到變化最大的一筆。比較相鄰共同觀測日，間隔可能超過一天。</small><div></div>";
  section.append(jumps);
  const buttons = ["左槽增加", "左槽減少", "右槽增加", "右槽減少"].map(
    (label) => {
      const button = document.createElement("button");
      jumps.querySelector("div")!.append(button);
      return { button, label };
    },
  );
  const signed = (v: number) => (v > 0 ? "+" : "") + v;
  function update(rows: Day[], ids: number[]) {
    const slots = [...ids].sort().join("-");
    if (slots !== pair || !rows.some((row) => row.day === pinned))
      pinned = undefined;
    pair = slots;
    mark.onclick = () => {
      pinned = rows[+cursor.value].day;
      draw();
    };
    clear.onclick = () => {
      pinned = undefined;
      draw();
    };
    swap.onclick = () => {
      const i = rows.findIndex((r) => r.day === pinned);
      if (i < 0) return;
      pinned = rows[+cursor.value].day;
      cursor.value = String(i);
      draw();
    };
    const first = rows[0].day,
      last = rows.at(-1)!.day;
    cursor.max = String(rows.length - 1);
    cursor.disabled = rows.length === 1;
    let stats: ReturnType<typeof leadChanges>;
    function draw() {
      const key = menu.value as Metric,
        selected = rows[+cursor.value];
      const title = menu.selectedOptions[0].text + "族群";
      const max = rows.reduce((v, r) => Math.max(v, ...r[key]), 1);
      const x = (d: number) =>
        first === last ? 640 : 130 + (1000 * (d - first)) / (last - first);
      const y = (n: number) => 490 - (300 * n) / max;
      const [left, right] = selected[key],
        gap = Math.abs(left - right);
      const status =
        "第 " +
        selected.day +
        " 天 · 左 " +
        left +
        " 隻、右 " +
        right +
        " 隻 · 相差 " +
        gap +
        " 隻";
      const prior = rows[+cursor.value - 1];
      const base = rows.find((r) => r.day === pinned);
      const delta = base ? baselineChange(base, selected, key) : [];
      const comparison = base
        ? `相較基準第 ${base.day} 天，左 ${signed(delta[0])} 隻、右 ${signed(delta[1])} 隻`
        : "";
      note.textContent = base
        ? comparison + `。兩日相隔 ${Math.abs(selected.day - base.day)} 天。`
        : "選定一天後，可與區間內其他日期比較。";
      swap.disabled = !base || base === selected;
      csv.hidden = !base;
      if (base) {
        csv.href =
          "data:text/csv;charset=utf-8," +
          encodeURIComponent(baselineCsv(base, selected, ids));
        csv.download = `EvoWorld-${ids.join("-")}-baseline-${base.day}-to-${selected.day}.csv`;
      } else csv.removeAttribute("href");
      clear.disabled = !base;
      mark.disabled = selected.day === pinned;
      const change = prior
        ? `與第 ${prior.day} 天相比，左 ${signed(left - prior[key][0])} 隻、右 ${signed(right - prior[key][1])} 隻。`
        : "區間首筆，無前筆可比較。";
      section.querySelector("p")!.textContent = status + "。" + change;
      cursor.setAttribute("aria-valuetext", `第 ${selected.day} 天`);
      canvas.setAttribute(
        "aria-label",
        title + "，實線為左側、虛線為右側。" + status + "。" + comparison,
      );
      c.fillStyle = "#102f40";
      c.fillRect(0, 0, 1200, 680);
      c.fillStyle = "#ffffff";
      c.font = "bold 48px sans-serif";
      c.fillText(title + " · 第 " + first + "～" + last + " 天", 54, 75);
      c.font = "38px sans-serif";
      c.lineWidth = 2;
      for (const n of new Set([0, Math.round(max / 2), max])) {
        c.fillStyle = "#c8dce5";
        c.textAlign = "right";
        c.fillText(String(n), 110, y(n) + 12);
        c.fillStyle = "#496578";
        c.fillRect(130, y(n), 1000, 2);
      }
      c.textAlign = "left";
      c.fillStyle = "#c8dce5";
      c.fillText("第 " + first + " 天", 130, 548);
      if (first !== last) {
        c.textAlign = "right";
        c.fillText("第 " + last + " 天", 1130, 548);
      }
      c.textAlign = "left";
      c.fillStyle = "#ecf9ff99";
      c.fillRect(x(selected.day) - 2, 175, 4, 330);
      if (base) {
        c.fillStyle = "#ffa6cb";
        for (let top = 178; top < 495; top += 24)
          c.fillRect(x(base.day) - 3, top, 6, 14);
      }
      ids.forEach((id, i) => {
        c.strokeStyle = c.fillStyle = i ? "#70e4d4" : "#ffd07b";
        c.fillText((i ? "右" : "左") + "槽 " + id, 190 + i * 550, 144);
        c.lineWidth = 9;
        c.setLineDash(i ? [24, 14] : []);
        c.beginPath();
        c.moveTo(54 + i * 550, 130);
        c.lineTo(160 + i * 550, 130);
        c.stroke();
        c.beginPath();
        for (const r of rows) c.lineTo(x(r.day), y(r[key][i]));
        c.stroke();
        c.setLineDash([]);
        c.beginPath();
        c.arc(
          x(selected.day),
          y(selected[key][i]),
          i ? 10 : 18,
          0,
          Math.PI * 2,
        );
        c.fill();
      });
      c.fillStyle = "white";
      for (const i of stats.turns) {
        const px = x(rows[i].day);
        c.beginPath();
        c.moveTo(px, 158);
        c.lineTo(px + 10, 169);
        c.lineTo(px, 180);
        c.lineTo(px - 10, 169);
        c.closePath();
        c.fill();
      }
      c.fillText(status, 54, base ? 603 : 630, 1090);
      if (base) {
        c.fillStyle = "#ffa6cb";
        c.fillText(comparison, 54, 656, 1090);
      }
    }
    function locate() {
      extremes(rows, menu.value as Metric).forEach(({ index, delta }, i) => {
        const { button, label } = buttons[i];
        button.disabled = index < 0;
        button.textContent =
          label +
          "\n" +
          (index < 0
            ? "無紀錄"
            : `第 ${rows[index].day} 天 · ${signed(delta)} 隻`);
        button.onclick =
          index < 0
            ? null
            : () => {
                cursor.value = String(index);
                draw();
              };
      });
      stats = leadChanges(rows, menu.value as Metric);
      counts.replaceChildren(
        ...[
          `左多 ${stats.left} 次`,
          `右多 ${stats.right} 次`,
          `平手 ${stats.ties} 次`,
          `換邊 ${stats.turns.length} 次`,
        ].map((text) => {
          const item = document.createElement("span");
          item.textContent = text;
          return item;
        }),
      );
      next.disabled = !stats.turns.length;
      cursor.value = String(largestGap(rows, menu.value as Metric));
      draw();
    }
    peak.onclick = menu.onchange = locate;
    next.onclick = () => {
      cursor.value = String(
        stats.turns.find((i) => i > +cursor.value) ?? stats.turns[0],
      );
      draw();
    };
    cursor.oninput = draw;
    download.onclick = () => {
      const a = document.createElement("a");
      a.href = canvas.toDataURL("image/png");
      a.download =
        "EvoWorld-" +
        ids.join("-") +
        "-" +
        menu.value +
        "-" +
        first +
        "-" +
        last +
        ".png";
      a.click();
    };
    locate();
  }
  return { section, update };
}
