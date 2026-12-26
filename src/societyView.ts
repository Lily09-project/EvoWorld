import { labels, type Policy, type run, type Trial } from "./society.ts";
import "./society.css";
type Result = ReturnType<typeof run>;
const keys = Object.keys(labels) as Policy[];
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
export function society(
  root: HTMLElement,
  download: (data: string, name: string) => void,
) {
  root.innerHTML = `<section class="society">
 <h2>群體實驗</h2>
 <p>同種子、120 隻、四季與開放廊道。兩組沿用相同的起始個體及食物，獨立運行，不改動主島。</p>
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
 <div id="societyOutput"></div></section>`;
  const form = root.querySelector("form")!,
    output = root.querySelector<HTMLElement>("#societyOutput")!,
    status = root.querySelector<HTMLElement>("#societyStatus")!;
  const save = root.querySelector<HTMLButtonElement>("#saveSociety")!;
  let worker: Worker | undefined;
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
      const r = pair[1];
      save.hidden = false;
      save.onclick = () =>
        download(
          JSON.stringify(pair, null, 2),
          "society-" + options.seed + ".json",
        );
      status.textContent = `種子 ${options.seed} · ${options.habitat} · ${options.enabled.map((k) => labels[k]).join("、") || "原始行為"} · 每步核帳通過，最大誤差 ${Math.max(...pair.map((a) => a.maxError)).toExponential(2)}`;
      const row = (title: string, read: (a: Result) => string | number) =>
        `<tr><th scope="row">${title}</th>${pair.map((a) => `<td>${read(a)}</td>`).join("")}</tr>`;
      output.innerHTML = `<table><thead><tr><th>指標</th><th>原始行為</th><th>實驗組</th></tr></thead><tbody>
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
 </tbody></table><p>實驗組存活差 ${r.population - pair[0].population} 隻。附加費為策略直接支出，移動代謝另計。達上限即截斷，觀察窗結束時仍共存無法推論長期穩定。</p>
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
    };
    worker.postMessage(options);
  };
  return () => worker?.terminate();
}
