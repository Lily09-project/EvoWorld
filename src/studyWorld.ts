import {
  groups,
  templates,
  prepare,
  check,
  type Edit,
  type Plan,
  type Brush,
} from "./study.ts";
import { land, type World } from "./engine.ts";
import { format } from "./studyGuide.ts";

export const worker = () =>
  new Worker(new URL("./study.worker.ts", import.meta.url), { type: "module" });
export function draw(canvas: HTMLCanvasElement, w: World, focus = 0) {
  const c = canvas.getContext("2d")!;
  c.fillStyle = "#b6d8d9";
  c.fillRect(0, 0, 640, 400);
  const palette = [
    "#b6d8d9",
    "#dbe9b7",
    "#8fc7a2",
    "#e8d0a3",
    "#79b4bb",
    "#84b6c4",
    "#7d8373",
    "#dfd6c2",
    "#bea78c",
  ];
  for (let i = 0; i < 16000; i++) {
    const x = i % 160,
      y = Math.floor(i / 160);
    c.fillStyle = palette[w.studioCover?.[i] ?? Number(land(x + 0.5, y + 0.5))];
    c.fillRect(x * 4, y * 4, 4, 4);
  }
  c.fillStyle = "#337454";
  for (const i of w.food)
    c.fillRect((i % 160) * 4, Math.floor(i / 160) * 4, 4, 4);
  for (const a of w.animals) {
    c.beginPath();
    c.arc(a.x * 4, a.y * 4, a.family === focus ? 7 : 3, 0, 2 * Math.PI);
    c.fillStyle =
      a.family === focus ? "#da3c1f" : a.speed >= 8 ? "#bd5511" : "#224e71";
    c.fill();
    c.strokeStyle = "#fef4da";
    c.stroke();
  }
}
const inputs = (spec: [string, string, number][]) =>
  spec
    .map(
      ([id, title, v]) =>
        "<label>" +
        title +
        '<input type="number" step="any" id="st' +
        id +
        '" value="' +
        v +
        '"></label>',
    )
    .join("");
export function editor(
  root: HTMLElement,
  read: () => Plan,
  update: () => void,
) {
  root.innerHTML =
    '<div class="stgrid"><div><canvas width="640" height="400" aria-label="第一種子初始世界，綠色食物，橙色快速，藍色慢速"></canvas><p>第一種子 · 綠色食物，橙色快速，藍色慢速。點圖或輸入座標。季節模型可在平地、森林與乾地間改繪。</p></div><div><div class="stline"><label>工具<select id="stbrush">' +
    ["食物", "移除", "個體", "草地", "森林", "乾地"]
      .map((t) => "<option>" + t + "</option>")
      .join("") +
    "</select></label>" +
    inputs([
      ["x", "X 0–159", 70],
      ["y", "Y 0–99", 50],
    ]) +
    '</div><div class="stline"><button id="stpaint">套用一格</button><button id="stundo">復原</button><button id="stredo">重做</button><button id="stempty">清空編輯</button></div><details><summary>個體模板與遺傳參數</summary><div class="stline"><button id="stfast">複製迅捷</button><button id="stslow">複製遠視</button></div><label>模板名稱<input id="stname" value="迅捷"></label><div class="stline">' +
    inputs([
      ["speed", "速度", 12],
      ["sight", "視野", 4],
      ["threshold", "繁殖門檻", 80],
      ["turn", "轉向機率", 0.3],
    ]) +
    '</div><p id="stcost"></p></details><small id="stedited"></small></div></div>';
  const el = (id: string) => root.querySelector<HTMLInputElement>("#st" + id)!;
  const canvas = root.querySelector("canvas")!;
  let edits: Edit[] = [],
    future: Edit[][] = [],
    history: number[] = [];
  const refresh = () => {
    try {
      const p = read();
      const w = prepare(p, p.seeds[0], p.rain[0]);
      draw(canvas, w);
      el("edited").textContent =
        edits.length +
        " 次變更 · 起始 " +
        w.animals.length +
        " 隻 / " +
        w.food.size +
        " 株";
    } catch (err) {
      canvas.getContext("2d")!.clearRect(0, 0, 640, 400);
      el("edited").textContent = String(err);
    }
  };
  const cost = () =>
    (el("cost").textContent =
      "草地全速每日消耗 " +
      format(
        3 +
          0.035 * Number(el("speed").value) ** 2 +
          0.05 * Number(el("sight").value) ** 2,
      ));
  el("speed").oninput = el("sight").oninput = cost;
  cost();
  for (const [i, name] of ["fast", "slow"].entries())
    el(name).onclick = () => {
      for (const [k, v] of Object.entries(templates[i]))
        el(k).value = String(v);
      cost();
    };
  const apply = (batch: Edit[]) => {
    const p = check({ ...read(), edits: [...edits, ...batch] });
    for (const s of p.seeds) prepare(p, s, p.rain[0]);
    history.push(batch.length);
    edits.push(...batch);
    update();
  };
  const paint = (cells?: number[]) => {
    const n = (key: string) => el(key).valueAsNumber;
    const x = n("x"),
      y = n("y"),
      tool = el("brush").value as Brush;
    try {
      if (
        !(
          Number.isInteger(x) &&
          Number.isInteger(y) &&
          x >= 0 &&
          x < 160 &&
          y >= 0 &&
          y < 100
        )
      )
        throw Error("請輸入格內整數座標");
      apply(
        (cells ?? [y * 160 + x]).map((cell) => ({
          tool,
          cell,
          ...(tool === "個體"
            ? {
                gene: {
                  name: el("name").value,
                  speed: n("speed"),
                  sight: n("sight"),
                  threshold: n("threshold"),
                  turn: n("turn"),
                },
              }
            : {}),
        })),
      );
      future = [];
    } catch (e) {
      el("edited").textContent = String(e);
    }
  };
  el("paint").onclick = () => paint();
  let stroke: Set<number> | undefined;
  let last: number | undefined;
  const point = (e: PointerEvent) => {
    if (!stroke) return;
    const box = canvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - box.left) * 160) / box.width),
      y = Math.floor(((e.clientY - box.top) * 100) / box.height);
    if (x < 0 || x >= 160 || y < 0 || y >= 100) return;
    if (last !== undefined && el("brush").value === "個體") return;
    const ox = last === undefined ? x : last % 160,
      oy = last === undefined ? y : Math.floor(last / 160);
    const n = Math.max(1, Math.abs(x - ox), Math.abs(y - oy));
    for (let i = 1; i <= n; i++)
      stroke.add(
        Math.round(oy + ((y - oy) * i) / n) * 160 +
          Math.round(ox + ((x - ox) * i) / n),
      );
    last = y * 160 + x;
    el("x").value = String(x);
    el("y").value = String(y);
    el("edited").textContent = "筆刷 · " + stroke.size + " 格";
  };
  canvas.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0 || el("paint").matches(":disabled"))
      return;
    canvas.setPointerCapture(e.pointerId);
    stroke = new Set();
    last = undefined;
    point(e);
  };
  canvas.onpointermove = (e) => {
    if (e.isPrimary) point(e);
  };
  canvas.onpointerup = (e) => {
    if (!stroke || !e.isPrimary) return;
    point(e);
    if (stroke.size && !el("paint").matches(":disabled")) paint([...stroke]);
    stroke = undefined;
  };
  canvas.onpointercancel = () => {
    stroke = undefined;
    refresh();
  };
  el("undo").onclick = () => {
    if (edits.length) future.push(edits.splice(-(history.pop() ?? 1)));
    update();
  };
  el("redo").onclick = () => {
    try {
      if (future.length) {
        apply(future.at(-1)!);
        future.pop();
      }
    } catch (e) {
      el("edited").textContent = String(e);
    }
  };
  el("empty").onclick = () => {
    if (edits.length) future.push(edits);
    history = [];
    edits = [];
    update();
  };
  return {
    refresh,
    get: () => edits,
    set: (items: Edit[]) => {
      edits = items.slice();
      history = items.map(() => 1);
      future = [];
    },
  };
}
export function inspect(
  root: HTMLElement,
  p: Plan,
  seed: number,
  rain: number,
  mutation = p.mutation,
) {
  const job = worker();
  let serial = 0,
    focus = 0;
  root.innerHTML =
    "<h3>重播 · " +
    seed +
    " / 雨量 " +
    rain +
    "% · 突變率 " +
    mutation +
    "% · 截止步 " +
    p.steps +
    '</h3><div class="stgrid"><div><canvas width="640" height="400" aria-label="事件世界快照"></canvas><p role="status">重建檢查點…</p></div><div><label>事件時間軸<select id="sttimeline"></select></label><label>指定步數<input type="number" id="sttick" value="' +
    p.steps +
    '"></label><div class="stline"><button id="stseek">跳轉</button><select id="stsize" aria-label="輸出畫幅"><option>640x400</option><option>1280x800</option><option>1600x1000</option><option>1080x1080</option><option>1920x1080</option><option>1080x1920</option></select><button id="stpng" disabled>匯出 PNG</button><button id="ststop">關閉重播</button></div><p>橙色為出生速度 ≥ 8 的快速組，藍色為慢速組。選取家系後以紅圈標示後代。</p></div></div><div id="stbins"></div>';
  const el = (id: string) => root.querySelector<HTMLInputElement>("#st" + id)!;
  const canvas = root.querySelector("canvas")!,
    status = root.querySelector("p")!,
    timeline = root.querySelector("select")!;
  const seek = (target: number) => {
    el("png").disabled = true;
    status.textContent = "重播中…";
    job.postMessage({
      plan: p,
      seed,
      rain,
      mutation,
      target,
      serial: ++serial,
    });
  };
  el("seek").onclick = () => seek(el("tick").valueAsNumber);
  el("stop").onclick = () => {
    job.terminate();
    root.replaceChildren();
  };
  el("png").onclick = () => {
    const a = document.createElement("a");
    const [width, height] = el("size").value.split("x").map(Number);
    const copy = document.createElement("canvas");
    copy.width = width;
    copy.height = height;
    const c = copy.getContext("2d")!,
      scale = Math.min(width / 640, height / 400);
    c.fillStyle = "#103c35";
    c.fillRect(0, 0, width, height);
    c.drawImage(
      canvas,
      (width - 640 * scale) / 2,
      (height - 400 * scale) / 2,
      640 * scale,
      400 * scale,
    );
    a.href = copy.toDataURL();
    a.download = "study-" + seed + "-" + rain + "-" + mutation + ".png";
    a.click();
  };
  timeline.onchange = () => {
    el("tick").value = timeline.value;
    seek(Number(timeline.value));
  };
  job.onerror = () => {
    status.textContent = "重播失敗，請重試";
  };
  job.onmessage = ({ data }) => {
    if (data.serial !== serial) return;
    if (data.error) {
      status.textContent = data.error;
      return;
    }
    const w: World = data.world,
      all = [...w.animals, ...w.dead];
    status.textContent =
      "第 " +
      w.tick +
      " 步 · 存活 " +
      w.animals.length +
      " · 已死亡 " +
      w.dead.length +
      " · 食物 " +
      w.food.size +
      " · " +
      (w.env?.season ?? "經典氣候");
    if (!timeline.length) {
      const events: [number, string][] = [
        [0, "建立世界"],
        ...p.edits.map((e, i): [number, string] => [
          0,
          "編輯 " + (i + 1) + " " + e.tool + " 格 " + e.cell,
        ]),
        ...(p.switchAt <= w.tick
          ? [[p.switchAt, "降雨干預"] as [number, string]]
          : []),
        [w.tick, w.animals.length ? "期末" : "滅絕"],
      ];
      if (w.env)
        for (let k = 5000; k <= w.tick; k += 5000) events.push([k, "換季"]);
      for (const a of all) {
        if (a.born)
          events.push([a.born, "#" + a.id + " 出生，親代 #" + a.parent]);
        if (a.died) events.push([a.died, "#" + a.id + " 死亡"]);
      }
      const f = document.createDocumentFragment();
      for (const [t, label] of events.sort((a, b) => a[0] - b[0]))
        f.append(new Option(t + " · " + label, String(t)));
      timeline.append(f);
      timeline.value = String(w.tick);
    }
    draw(canvas, w, focus);
    el("png").disabled = false;
    const end = w.animals.length ? w.tick : el("tick").valueAsNumber;
    const bins = groups(all, end, p.switchAt);
    const longer = new Map(
      groups(all, end, p.switchAt, 2000).map((b) => [b.key, b]),
    );
    el("bins").innerHTML =
      '<h3>世代與策略 · 同一步末狀態</h3><p>出生後滿 500 步的批次才納入存活與子代分母，觀察不足另列。原引擎最早於 600 步繁殖，因此前 500 步子代數為零。各分類重疊，請勿相加。</p><div class="stscroll"><table><thead><tr><th>組別</th><th>有效</th><th>存活率</th><th>2,000 步平均子代（有效）</th><th>歷史 · 500 步平均子代</th><th>觀察不足</th><th>現存</th></tr></thead><tbody>' +
      bins
        .map(
          (b) =>
            "<tr><td>" +
            (b.key.startsWith("家系")
              ? '<button data-family="' +
                b.key.slice(3) +
                '">' +
                b.key +
                "</button>"
              : b.key) +
            "</td><td>" +
            b.n +
            "</td><td>" +
            format(b.survival) +
            "</td><td>" +
            format(longer.get(b.key)?.fertility ?? null) +
            "（" +
            (longer.get(b.key)?.n ?? 0) +
            "）</td><td>" +
            format(b.fertility) +
            "</td><td>" +
            b.partial +
            "</td><td>" +
            b.alive +
            "</td></tr>",
        )
        .join("") +
      '</tbody></table></div><p id="stlineage"></p>';
    const family = () => {
      draw(canvas, w, focus);
      if (focus)
        el("lineage").textContent =
          "家系 " +
          focus +
          " · " +
          all
            .filter((a) => a.family === focus)
            .sort((a, b) => a.id - b.id)
            .map(
              (a) =>
                "#" +
                a.id +
                " ← " +
                (a.parent ? "#" + a.parent : "始祖") +
                "（速度 " +
                format(a.speed) +
                "、視野 " +
                format(a.sight) +
                "）",
            )
            .join(" · ");
    };
    el("bins").onclick = (e) => {
      const n = (e.target as HTMLElement).dataset.family;
      if (n) {
        focus = Number(n);
        family();
      }
    };
    family();
  };
  seek(p.steps);
  return () => job.terminate();
}
