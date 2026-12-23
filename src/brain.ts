import { network, type Animal } from "./engine.ts";
import type { Log } from "./session.ts";
import "./brain.css";
const labels = [
  "能量比例",
  "日齡比例",
  "前後距離",
  "側向距離",
  "發現目標",
  "食物密度",
  "鄰居密度",
  "前方陸地",
  ...Array.from({ length: 6 }, (_, i) => "隱藏 " + (i + 1)),
  "轉向",
  "速度",
];
const fmt = (n: number) => n.toFixed(4);
export function inspectNetwork(a: Animal) {
  if (!a.decision || a.inferred === undefined) return;
  const inputs = a.decision.slice(0, 8),
    { hidden, outputs } = network(inputs, a.weights);
  const values = [...inputs, ...hidden, ...outputs];
  const edges = a.weights.map((weight, index) => {
    const last = index >= 54,
      n = last ? 7 : 9,
      k = last ? index - 54 : index;
    const to = (last ? 14 : 8) + Math.floor(k / n),
      from = k % n === 0 ? -1 : (last ? 8 : 0) + (k % n) - 1;
    const input = from === -1 ? 1 : values[from];
    return { index, from, to, weight, input, product: input * weight };
  });
  return { values, edges, inputs, outputs };
}
type Probe = {
  animal?: Animal;
  parent?: Animal;
  side: number;
  log: Log;
  tick: number;
};
export function showBrain(
  box: HTMLElement,
  { animal: a, parent, side, log, tick }: Probe,
  save: (v: string, n: string) => void,
  step: () => void,
  tree: () => void,
) {
  if (!a) {
    box.textContent = "找不到個體，請返回世界重新選取。";
    return;
  }
  const net = inspectNetwork(a);
  const island = side ? "B" : "A",
    time = a.died ?? tick;
  const head =
    "<small>" +
    island +
    " 島　/　種子 " +
    log.config.seed +
    "　/　第 " +
    time +
    " 步" +
    (a.died ? " · 死亡紀錄" : "") +
    "</small><h2>個體 #" +
    a.id +
    " 的決策</h2>";
  if (!net || !log.config.brain || a.species === "hunter") {
    box.innerHTML =
      head +
      "<p>" +
      (a.species === "hunter"
        ? "獵手依獵物位置追逐。"
        : log.config.brain
          ? "尚無決策，幼體需等待下一次感知。"
          : (log.config.seasonal ? "季節世界採用規則控制。" : "規則控制 · ") +
            (a.target < 0 ? "沿路搜尋" : "前往食物格 " + a.target)) +
      " 速度 " +
      fmt(a.v) +
      " 格／日。</p>";
    return;
  }
  const {
    values,
    edges,
    inputs,
    outputs: [u, v],
  } = net;
  const changes = parent
    ? a.weights.flatMap((w, i) => (parent.weights[i] === w ? [] : [i]))
    : [];
  const action = (x: number, y: number) =>
    fmt(x * 0.55) + " rad · " + fmt((a.speed * (1 + y)) / 2) + " 格／日";
  const compare = parent ? network(inputs, parent.weights).outputs : null;
  const prev = parent && inspectNetwork(parent);
  const x = (i: number) => (i < 8 ? 120 : i < 14 ? 355 : 584);
  const y = (i: number) =>
    i < 8 ? 26 + i * 37 : i < 14 ? 63 + (i - 8) * 37 : 118 + (i - 14) * 74;
  box.innerHTML =
    head +
    '<div class="brain"><div class="btools"><button id="bNext" ' +
    (a.died ? "disabled" : "") +
    '>下一步</button><button id="bAuto">自動單步</button><button id="bTree">家族樹</button><button id="bCsv">決策 CSV</button><button id="bJson">重播 JSON</button></div><div class="bstat"><div>第 ' +
    a.inferred +
    " 步推論 · " +
    (time === a.inferred ? "重新感知" : "沿用輸出") +
    "<b>" +
    action(u, v) +
    "</b></div><div>本步結果 · " +
    ([a.fleeing ? "逃逸" : "", a.blocked ? "碰壁轉向" : ""]
      .filter(Boolean)
      .join("、") || "正常移動") +
    "<b>朝向 " +
    fmt(a.angle) +
    " rad · 位移 " +
    fmt(a.motion ?? 0) +
    " 格</b></div></div>" +
    '<div class="bgrid"><div><svg viewBox="0 0 700 310" aria-hidden="true">' +
    edges
      .filter((e) => e.from >= 0)
      .map(
        (e) =>
          '<line data-to="' +
          e.to +
          '" x1="' +
          x(e.from) +
          '" y1="' +
          y(e.from) +
          '" x2="' +
          x(e.to) +
          '" y2="' +
          y(e.to) +
          '" stroke="' +
          (e.weight < 0 ? "#b54719" : "#18706a") +
          '" ' +
          (e.weight < 0 ? 'stroke-dasharray="4 3"' : "") +
          ' stroke-width="' +
          (1 + Math.abs(e.weight) * 1.3) +
          '"/>',
      )
      .join("") +
    values
      .map(
        (value, i) =>
          '<g data-idx="' +
          i +
          '"><circle cx="' +
          x(i) +
          '" cy="' +
          y(i) +
          '" r="10"/><text x="' +
          (i < 8 ? 104 : i < 14 ? 355 : 600) +
          '" y="' +
          (y(i) + (i >= 8 && i < 14 ? 5 : 4)) +
          '" text-anchor="' +
          (i < 8 ? "end" : i < 14 ? "middle" : "start") +
          '">' +
          (i >= 8 && i < 14 ? i - 7 : labels[i] + " " + fmt(value)) +
          "</text></g>",
      )
      .join("") +
    '</svg><small>實線為正，虛線為負。線越粗，權重絕對值越大。</small></div><div><label>查詢節點 <select id="bNode">' +
    labels
      .map(
        (l, i) =>
          '<option value="' +
          i +
          '">' +
          l +
          "　" +
          fmt(values[i]) +
          "</option>",
      )
      .join("") +
    '</select></label><div id="bInfo" aria-live="polite"></div></div></div>' +
    '<div class="bcompare"><h3>親子對照</h3>' +
    (parent && compare
      ? "親代 #" +
        parent.id +
        " · 68 項中 " +
        changes.length +
        " 項改變<p>套用子代輸入與速限，親代網路給出 " +
        action(compare[0], compare[1]) +
        "。此處只比較參數對單步決策的影響。</p>" +
        (prev
          ? "親代原始決策（第 " +
            parent.inferred +
            " 步）　" +
            fmt(prev.outputs[0] * 0.55) +
            " rad · " +
            fmt((parent.speed * (1 + prev.outputs[1])) / 2) +
            " 格／日。"
          : "親代沒有推論紀錄。") +
        changes
          .map(
            (i) =>
              "<div>參數 " +
              i +
              "　" +
              fmt(parent.weights[i]) +
              " → " +
              fmt(a.weights[i]) +
              "</div>",
          )
          .join("")
      : "初始族群沒有親代資料。") +
    "</div></div>";
  const select = box.querySelector<HTMLSelectElement>("#bNode")!;
  function choose(i: number) {
    select.value = String(i);
    box
      .querySelectorAll<SVGElement>("[data-to]")
      .forEach(
        (l) => (l.style.opacity = l.dataset.to === String(i) ? "1" : ".15"),
      );
    box
      .querySelectorAll("[data-idx]")
      .forEach((g) =>
        g.classList.toggle("active", g.getAttribute("data-idx") === String(i)),
      );
    const rows = edges.filter((e) => e.to === i);
    box.querySelector("#bInfo")!.innerHTML =
      i < 8
        ? "<p>" +
          [
            "能量 ÷ 120",
            "年齡（日）÷ 60",
            "目標沿前進方向的投影 ÷ 視野",
            "目標沿側向的投影 ÷ 視野",
            "有目標為 1，否則為 0",
            "視野內食物數 ÷ 6，上限 1",
            "其他個體數 ÷ 6，上限 1",
            "前方可行距離 ÷ 視野，上限 1",
          ][i] +
          "</p>"
        : "<table><caption>" +
          labels[i] +
          " · tanh(" +
          fmt(rows.reduce((sum, e) => sum + e.product, 0)) +
          ") = " +
          fmt(values[i]) +
          "</caption><thead><tr><th>來源</th><th>權重</th><th>乘積</th></tr></thead><tbody>" +
          rows
            .map(
              (e) =>
                '<tr><th scope="row">' +
                (labels[e.from] ?? "偏置") +
                "</th><td>" +
                fmt(e.weight) +
                "</td><td>" +
                fmt(e.product) +
                "</td></tr>",
            )
            .join("") +
          "</tbody></table>";
  }
  choose(15);
  select.onchange = () => choose(+select.value);
  box
    .querySelectorAll<SVGGElement>("g[data-idx]")
    .forEach((g) => (g.onclick = () => choose(Number(g.dataset.idx))));
  const bind = (id: string, fn: () => void) =>
    (box.querySelector<HTMLButtonElement>("#" + id)!.onclick = fn);
  bind("bNext", step);
  bind("bTree", tree);
  bind("bJson", () =>
    save(
      JSON.stringify({ ...log, selection: { side, id: a.id, tick: time } }),
      "brain.json",
    ),
  );
  bind("bCsv", () =>
    save(
      [
        "engine,seed,island,id,tick,decision,layer,node,index,source,input,weight,product,activation",
        ...edges.map((e) =>
          [
            log.engine ?? "1.0.0",
            log.config.seed,
            island,
            a.id,
            time,
            a.inferred,
            e.to < 14 ? "hidden" : "output",
            labels[e.to],
            e.index,
            labels[e.from] ?? "偏置",
            e.input,
            e.weight,
            e.product,
            values[e.to],
          ].join(","),
        ),
      ].join("\n"),
      "brain.csv",
    ),
  );
}
