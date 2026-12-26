import { labels, type Policy, type run, type Trial } from "./society.ts";
import { DAY } from "./engine.ts";
import { explain } from "./extinction.ts";
import { lineChart } from "./lineChart.ts";
import type { Census } from "./societyTrace.ts";
import { sideNames, traceSection } from "./societyTraceView.ts";

type Result = ReturnType<typeof run>;
const keys = Object.keys(labels) as Policy[];
const places = { grass: "草地", sparse: "稀疏", oasis: "綠洲" };
const fmt = (n: number) =>
  n.toLocaleString("zh-TW", { maximumFractionDigits: 4 });
function ratio(value: number, n: number, percent = true) {
  return (
    (n
      ? fmt((value / n) * (percent ? 100 : 1)) + (percent ? "%" : "")
      : "無樣本") +
    "（" +
    fmt(value) +
    " / " +
    n +
    "）"
  );
}
// One seed, with and without the chosen strategies.
export function pairPanel(
  root: HTMLElement,
  download: (data: string, name: string) => void,
) {
  root.innerHTML = `<p>同種子、120 隻、四季與開放廊道。兩組沿用相同的起始個體及食物，獨立運行，不改動主島。</p>
 <form id="societyForm">
 <fieldset><legend>觀察條件</legend>
 <label>種子<input type="number" required min="1" max="2147483647" name="seed" value="2048"></label>
 <label>環境<select name="habitat"><option value="grass">草地</option><option value="sparse">稀疏</option><option value="oasis">綠洲</option></select></label>
 <label>觀察窗<select name="ticks"><option value="1000">5 天</option><option value="4000">20 天</option><option value="10000">50 天</option></select></label></fieldset>
 <fieldset><legend>實驗組策略 · 第 1 步啟用</legend>
 ${keys.map((k) => `<label><input type="checkbox" name="policy" value="${k}" ${k === "share" ? "checked" : ""}>${labels[k]}</label>`).join("")}</fieldset>
 <button id="runSociety" type="submit">執行配對</button>
 <button type="button" id="saveSociety" hidden>下載結果 JSON</button>
 </form>
 <p role="status" id="societyStatus">全數取消可檢查基準重現性。每步能量誤差須小於 0.000001。</p>
 <div id="societyOutput"></div>`;
  const form = root.querySelector("form")!,
    output = root.querySelector<HTMLElement>("#societyOutput")!,
    status = root.querySelector<HTMLElement>("#societyStatus")!;
  const save = root.querySelector<HTMLButtonElement>("#saveSociety")!;
  let worker: Worker | undefined,
    tracing: ReturnType<typeof traceSection> | undefined;
  form.onsubmit = (e) => {
    e.preventDefault();
    const data = new FormData(form);
    const options: Trial = {
      seed: Number(data.get("seed")),
      habitat: data.get("habitat") as Trial["habitat"],
      ticks: Number(data.get("ticks")),
      enabled: data.getAll("policy") as Policy[],
    };
    worker?.terminate();
    tracing?.dispose();
    save.hidden = true;
    output.replaceChildren();
    status.textContent = "配對運算中，重跑會取消本次。";
    worker = new Worker(new URL("./societyWorker.ts", import.meta.url), {
      type: "module",
    });
    worker.onerror = () => {
      status.textContent = "運算失敗，請重試。";
    };
    worker.onmessage = ({ data }) => {
      worker?.terminate();
      if (data.error) {
        status.textContent = data.error;
        return;
      }
      const pair: Result[] = data.pair;
      save.hidden = false;
      save.onclick = () =>
        download(
          JSON.stringify(pair, null, 2),
          "society-" + options.seed + ".json",
        );
      status.textContent = `種子 ${options.seed} · ${places[options.habitat]} · ${options.enabled.map((k) => labels[k]).join("、") || "原始行為"} · 每步核帳通過，最大誤差 ${Math.max(...pair.map((a) => a.maxError)).toExponential(2)}`;
      render(pair, options, data.people);
    };
    worker.postMessage(options);
  };
  function render(pair: Result[], options: Trial, people: Census[]) {
    const r = pair[1],
      ticks = options.ticks;
    const row = (title: string, read: (a: Result) => string | number) =>
      `<tr><th scope="row">${title}</th>${pair.map((a) => `<td>${read(a)}</td>`).join("")}</tr>`;
    output.innerHTML = `<div class="so-pair">${pair
      .map(
        (
          a,
          i,
        ) => `<section><h3>${sideNames[i]}</h3><div data-chart="${i}"></div>
 ${
   a.losses.length
     ? [...a.losses]
         .sort((p, q) => p.tick - q.tick)
         .map(
           (l) =>
             `<p class="so-loss">${explain(l)} <button type="button" data-last="${l.last.id}" data-side="${i}">追蹤最後一隻 #${l.last.id}</button></p>`,
         )
         .join("")
     : `<p>${a.tick < ticks ? "達到隻數上限後停止，之後的情況未知。" : "觀察窗內草食者與獵手都還在。"}</p>`
 }</section>`,
      )
      .join("")}</div>
 <section id="soTrace"></section>
 <details><summary>兩組完整指標</summary><table><thead><tr><th>指標</th><th>原始行為</th><th>實驗組</th></tr></thead><tbody>
 ${row("觀察步數", (a) => "0–" + a.tick)}
 ${row("結局 · 存活", (a) => a.outcome + " · " + a.population)}
 ${row("捕食成功 / 追逐步", (a) => ratio(a.kills, a.hunts))}
 ${row("覓食距離 / 移動步", (a) => ratio(a.path, a.segments, false))}
 ${row("逃逸耗能 / 逃逸步", (a) => ratio(a.escapeEnergy, a.escapes, false))}
 ${row("定居 / 越界", (a) => ratio(a.settled, a.crossings))}
 ${row("存續家系 / 創始家系", (a) => ratio(a.families, a.count))}
 ${row("草食滅絕步", (a) => a.grazerExtinct ?? "未觀察到")}
 ${row("獵食滅絕步", (a) => a.hunterExtinct ?? "未觀察到")}
 ${row("遺傳性狀 · 存活平均速度", (a) => (a.meanSpeed === null ? "—" : fmt(a.meanSpeed)))}
 ${row("合作轉移能量", (a) => a.shared)}
 ${keys.map((k) => row(labels[k] + "附加費", (a) => fmt(a.costs[k]))).join("")}
 </tbody></table></details><p>實驗組存活差 ${r.population - pair[0].population} 隻。附加費為策略直接支出，移動代謝另計。達上限即截斷，觀察窗結束時仍共存無法推論長期穩定。單一種子的差異可能只是巧合，請以「策略比較」的多種子結果為準。</p>
 <details><summary>實驗組群體時間軸 · 最近 ${r.events.length} 筆</summary>
 ${r.events
   .slice()
   .reverse()
   .map(
     (ev) =>
       `<p>第 ${ev.tick} 步 · ${labels[ev.kind]}<br>${ev.before.map((a, i) => `#${a.id}（${a.parent ? "親代 #" + a.parent : "創始"} · 家系 #${a.family}）${fmt(a.energy)} → ${fmt(ev.after[i])}`).join("<br>")}</p>`,
   )
   .join("")}
 </details>`;
    const peak = Math.max(
      ...pair.flatMap((a) => a.days.flatMap((d) => d.slice(0, 2))),
    );
    const max = Math.ceil(peak / 50) * 50;
    pair.forEach((a, i) =>
      lineChart(output.querySelector(`[data-chart="${i}"]`)!, {
        label: sideNames[i] + "每日隻數",
        days: ticks / DAY,
        max,
        ticks: [0, max / 2, max],
        show: (v) => String(Math.round(v)),
        series: [
          {
            name: "草食者",
            color: "--so-grazer",
            values: a.days.map((d) => d[0]),
          },
          {
            name: "獵手",
            color: "--so-hunter",
            values: a.days.map((d) => d[1]),
          },
        ],
      }),
    );
    tracing = traceSection(
      output.querySelector("#soTrace")!,
      options,
      people,
      download,
    );
    output.querySelectorAll<HTMLButtonElement>("[data-last]").forEach((b) => {
      b.onclick = () =>
        tracing!.show(Number(b.dataset.side), Number(b.dataset.last));
    });
  }
  return {
    show(options: Trial) {
      for (const [name, value] of [
        ["seed", options.seed],
        ["habitat", options.habitat],
        ["ticks", options.ticks],
      ] as const)
        (form.elements.namedItem(name) as HTMLInputElement).value =
          String(value);
      for (const box of form.querySelectorAll<HTMLInputElement>(
        "[name=policy]",
      ))
        box.checked = options.enabled.includes(box.value as Policy);
      form.requestSubmit();
    },
    dispose: () => {
      worker?.terminate();
      tracing?.dispose();
    },
  };
}
