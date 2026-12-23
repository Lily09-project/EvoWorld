import "./studio.css";
import {
  initial,
  check,
  metrics,
  prepare,
  type Metric,
  type Plan,
  type Row,
} from "./study.ts";
import { editor, inspect, worker } from "./studyWorld.ts";
import {
  format,
  summary,
  report,
  parseQuestion,
  toPlan,
  draft,
  prompt,
  fromModel,
  lookup,
} from "./studyGuide.ts";
import { askLocal } from "./localAI.ts";
type FileSave = (data: string, name: string) => void;
type Experiment = {
  plan: Plan;
  rows: Row[];
  errors: Map<string, string>;
  origin: string;
};
let last: Experiment | undefined, previous: Experiment | undefined;
const option = (x: number | string, label = String(x)) =>
  '<option value="' + x + '">' + label + "</option>";
const field = (id: string, label: string, type = "number") =>
  "<label>" + label + '<input type="' + type + '" id="s' + id + '"></label>';
const numberList = (s: string) => {
  const list = s
    .trim()
    .split(/[\s,，、]+/)
    .map(Number);
  if (!s.trim() || list.some((n) => !Number.isInteger(n)))
    throw Error("請以逗號分隔整數");
  if (new Set(list).size !== list.length)
    throw Error("有重複條件，請移除重複值");
  return list;
};
const key = (seed: number, rain: number) => seed + "_" + rain;
const jobs = (plan: Plan) =>
  plan.seeds.flatMap((seed) => plan.rain.map((rain) => ({ seed, rain })));
export function studio(root: HTMLElement, download: FileSave) {
  root.innerHTML = `<section id="study">
 <small>EVOWORLD　/　STUDIO</small>
 <h2>批次研究室</h2><p>在獨立世界改變降雨，逐一比較相同種子。原世界已暫停，三個存檔槽都不會改寫。</p>
 <article>
 <details id="shelp"><summary>實驗助理 · 問題轉草稿</summary>
 <label>用一句話設計降雨比較<textarea maxlength="300" id="squestion">比較正常與 50% 雨量下的期末隻數，3 組種子，各 2000 步</textarea></label>
 <div class="stline"><button id="srules">規則解析</button><button id="sai">本機 AI 試作</button><button id="sclear">清除問題</button></div>
 <p>本機模型核對指標，規則處理數值。報告可問「查種子 2048 雨量 50% 出生數」。草稿以經典模型、種子 2048 起、120 隻、突變率 8% 為預設。套用將重設下方草稿與編輯，仍須另按確認才會執行。</p><p id="sproposal" role="status"></p><button id="sapply" hidden>套用草稿</button>
 </details></article>
 <fieldset id="sinputs"><legend>01　實驗設定</legend>
 <div class="stline"><label>模型<select id="smodel">${option("classic", "經典") + option("seasonal", "季節") + option("neural", "神經")}</select></label>
 ${field("count", "起始隻數") + field("steps", "每次步數") + field("mutation", "突變率 %") + field("switchAt", "干預步")}</div>
 <div class="stline">${field("rain", "雨量 % · 第一項為對照", "text") + field("seeds", "相同種子清單", "text")}</div>
 <div class="stline"><button id="sreset">重設</button><button id="seight">八情境</button><button id="sthirty">30 組種子</button><button id="simport">匯入設定</button><input id="sfile" type="file" accept=".json" hidden><button id="sconfig">下載設定</button></div>
 <details id="seditor"><summary>初始世界與個體模板</summary><div id="sworld"></div></details>
 </fieldset>
 <article><strong id="scost"></strong><p id="sstatus" role="status"></p><progress value="0" max="1"></progress>
 <div class="stline"><button id="srun" class="primary">確認並執行</button><button id="scancel" disabled>取消</button><button id="sresume">重試或接續</button><button id="sold">切換前次報告</button></div></article>
 <article id="soutput" hidden><h3>02　配對結果</h3><small id="scontext"></small>
 <div class="stline"><label>實驗雨量<select id="sarm"></select></label><label>指標<select id="smetric">${Object.entries(
   metrics,
 )
   .map(([k, v]) => option(k, v))
   .join("")}</select></label></div>
 <div id="sreport"></div>
 <div class="stline"><button id="scsv">原始 CSV</button><button id="smd">報告 MD</button><button id="sjson">重跑 JSON</button><button id="sbundle">研究包</button><button id="srerun">複製至設定</button></div>
 <details><summary>原始列與失敗原因</summary><div class="stscroll" id="sraw"></div></details>
 <section id="sreplay"></section></article></section>`;
  const el = (k: string) => root.querySelector<HTMLInputElement>("#s" + k)!;
  const btn = (k: string, fn: () => void) => (el(k).onclick = fn);
  const meter = root.querySelector("progress")!,
    fieldset = root.querySelector("fieldset")!;
  let active: Worker | undefined,
    done = () => {},
    controller: AbortController | undefined,
    origin = "手動設定",
    proposal: ReturnType<typeof draft> | undefined,
    method = "";
  const notify = (msg: string) => (el("status").textContent = msg);
  const read = () =>
    check({
      ...initial,
      model: el("model").value,
      seeds: numberList(el("seeds").value),
      rain: numberList(el("rain").value),
      steps: el("steps").valueAsNumber,
      mutation: el("mutation").valueAsNumber,
      count: el("count").valueAsNumber,
      switchAt: el("switchAt").valueAsNumber,
      edits: ed.get(),
    });
  const update = () => {
    el("run").disabled = true;
    try {
      const p = read(),
        n = p.seeds.length * p.rain.length;
      el("cost").textContent =
        n +
        " 次 · " +
        (n * p.steps).toLocaleString("zh-TW") +
        " 步 · " +
        p.rain[0] +
        "% 對照 → " +
        p.rain.slice(1).join(" / ") +
        "% · 僅改雨量 · 其餘條件固定";
      el("run").disabled = !!active;
    } catch (e) {
      el("cost").textContent = String(e);
    }
    if ((el("editor") as unknown as HTMLDetailsElement).open) ed.refresh();
  };
  const ed = editor(el("world"), read, update);
  el("editor").ontoggle = update;
  fieldset.oninput = () => {
    origin = "手動設定";
    update();
  };
  const fill = (p: Plan, source = "手動設定") => {
    if (active) return;
    for (const k of [
      "model",
      "rain",
      "seeds",
      "steps",
      "count",
      "mutation",
      "switchAt",
    ] as const)
      el(k).value = String(p[k]);
    ed.set(p.edits);
    origin = source;
    update();
  };
  const metric = () => el("metric").value as Metric;
  const csv = (e: Experiment) => {
    const keys = [
      "population",
      "births",
      "extinct",
      "speed",
      "survival",
      "fertility",
      "offspring",
      "fast",
      "slow",
      "partial",
      "tick",
    ] as const;
    return [
      "seed,rain,status," + keys.join(","),
      ...jobs(e.plan).map(({ rain, seed }) => {
        const row = e.rows.find((v) => v.seed === seed && v.rain === rain);
        return [
          seed,
          rain,
          row ? "ok" : e.errors.has(key(seed, rain)) ? "failed" : "incomplete",
          ...keys.map((k) => row?.[k] ?? ""),
        ].join(",");
      }),
    ].join("\n");
  };
  const result = () => {
    if (!last) return;
    const { plan: p, rows, errors, origin } = last;
    const r = Number(el("arm").value),
      m = metric();
    const { data, st, label, details, limitation } = summary(p, rows, r, m);
    const scale = Math.max(0.00001, ...data.map((v) => Math.abs(v.diff ?? 0)));
    el("context").textContent =
      origin +
      " · " +
      p.model +
      " · " +
      p.steps +
      " 步 · " +
      p.count +
      " 隻初始 + " +
      p.edits.filter((e) => e.tool === "個體").length +
      " 隻新增 · 干預步 " +
      p.switchAt +
      " · 已完成 " +
      rows.length +
      "/" +
      jobs(p).length +
      "，失敗 " +
      errors.size;
    el("report").innerHTML =
      "<strong>" +
      label +
      "</strong><p>" +
      details +
      limitation +
      '</p><p>比例範圍 0～1。區間以種子為單位固定重抽 10,000 次。早期滅絕保留零族群，速度均值留空。漂變及初始組成也可能影響差異，建議再換一批種子。</p><div class="stscroll"><table><thead><tr><th>種子</th><th>對照</th><th>實驗</th><th>差值</th><th>負 ← 0 → 正</th></tr></thead><tbody>' +
      data
        .map(
          ({ seed, a, b, diff }) =>
            "<tr><td>" +
            seed +
            "</td>" +
            [a, b]
              .map(
                (v, i) =>
                  "<td>" +
                  (v === null
                    ? "—"
                    : '<button title="開啟事件重播" data-at="' +
                      seed +
                      "," +
                      (i ? r : p.rain[0]) +
                      '">' +
                      format(v) +
                      "</button>") +
                  "</td>",
              )
              .join("") +
            "<td>" +
            format(diff) +
            '</td><td><div class="stbar"><i style="width:' +
            (Math.abs(diff ?? 0) * 50) / scale +
            "%;" +
            ((diff ?? 0) < 0 ? "right:50%;background:#d47740" : "left:50%") +
            '"></i></div></td></tr>',
        )
        .join("") +
      "</tbody></table></div><small>點數值開啟事件時間軸與家系。— 代表缺值或尚未完成。</small>";
    el("raw").innerHTML =
      "<table><thead><tr><th>種子</th><th>雨量</th><th>期末</th><th>出生</th><th>滅絕</th><th>觀察不足</th></tr></thead><tbody>" +
      rows
        .map(
          (a) =>
            "<tr><td>" +
            a.seed +
            "</td><td>" +
            a.rain +
            "%</td><td>" +
            a.population +
            "</td><td>" +
            a.births +
            "</td><td>" +
            a.extinct +
            "</td><td>" +
            a.partial +
            "</td></tr>",
        )
        .join("") +
      "</tbody></table>";
    for (const [k, v] of errors) {
      const p = document.createElement("p");
      p.textContent = k + " · " + v;
      el("raw").append(p);
    }
  };
  el("report").onclick = (e) => {
    const at = (e.target as HTMLElement).dataset.at;
    if (!at || !last) return;
    done();
    const [seed, rain] = at.split(",").map(Number);
    done = inspect(el("replay"), last.plan, seed, rain);
    el("replay").scrollIntoView({ block: "start" });
  };
  const refresh = () => {
    done();
    el("replay").replaceChildren();
    el("output").hidden = !last;
    if (last) {
      el("arm").innerHTML = last.plan.rain
        .slice(1)
        .map((r) => option(r, r + "%"))
        .join("");
      result();
    }
  };
  el("arm").onchange = el("metric").onchange = () => {
    done();
    el("replay").replaceChildren();
    result();
  };
  const controls = () => {
    fieldset.disabled =
      el("run").disabled =
      el("old").disabled =
      el("rerun").disabled =
      el("resume").disabled =
      el("apply").disabled =
        !!active;
    el("old").disabled = !!active || !previous;
    el("resume").disabled =
      !!active || !last || last.rows.length === jobs(last.plan).length;
    el("cancel").disabled = !active;
    update();
  };
  const stop = (msg: string) => {
    active?.terminate();
    active = undefined;
    controls();
    notify(msg);
    result();
  };
  function launch(resume = false) {
    if (active) return;
    let plan: Plan;
    try {
      plan = resume && last ? last.plan : read();
      for (const seed of plan.seeds) prepare(plan, seed, plan.rain[0]);
    } catch (e) {
      notify(String(e));
      return;
    }
    if (!resume) {
      previous = last;
      last = { plan, rows: [], errors: new Map(), origin };
    }
    const e = last!;
    e.errors.clear();
    const list = jobs(plan).filter(
      (v) => !e.rows.some((r) => v.seed === r.seed && r.rain === v.rain),
    );
    const w = (active = worker());
    controls();
    refresh();
    meter.max = jobs(plan).length;
    const next = () => {
      meter.value = e.rows.length + e.errors.size;
      const v = list.shift();
      if (!v) {
        stop("批次結束 · 成功 " + e.rows.length + "，失敗 " + e.errors.size);
        return;
      }
      notify(
        "計算 " +
          (meter.value + 1) +
          " / " +
          meter.max +
          " · 種子 " +
          v.seed +
          " · 雨量 " +
          v.rain +
          "%",
      );
      w.onmessage = ({ data }) => {
        if (active !== w) return;
        if (data.error) e.errors.set(key(v.seed, v.rain), data.error);
        else e.rows.push(data.row);
        next();
      };
      w.onerror = () => {
        if (active === w) stop("運算中斷，已完成列可接續");
      };
      w.postMessage({ ...v, plan });
    };
    next();
  }
  btn("run", () => launch());
  btn("resume", () => {
    if (last) fill(last.plan, last.origin);
    launch(true);
  });
  btn("cancel", () => stop("已取消 · 保留已完成結果"));
  btn("old", () => {
    if (!previous) return;
    [previous, last] = [last, previous];
    refresh();
    controls();
    notify("已切換報告，下方為切換後的結果");
  });
  btn("rerun", () => {
    if (last) fill(last.plan, last.origin);
  });
  btn("reset", () => fill(initial));
  btn("eight", () =>
    fill({
      ...initial,
      rain: [100, 50, 0, 25, 75, 125, 150, 200],
      steps: 10000,
      seeds: Array.from({ length: 10 }, (_, i) => 2048 + i),
    }),
  );
  btn("thirty", () => {
    el("seeds").value = Array.from({ length: 30 }, (_, i) => 2048 + i).join(
      ",",
    );
    update();
  });
  btn("config", () => {
    try {
      download(JSON.stringify(read()), "study.json");
    } catch (e) {
      notify(String(e));
    }
  });
  btn("import", () => el("file").click());
  el("file").onchange = async () => {
    const f = el("file").files?.[0];
    el("file").value = "";
    if (!f) return;
    try {
      if (f.size > 500000) throw Error("檔案超過 500 kB");
      const x = JSON.parse((await f.text()).replace(/^\uFEFF/, ""));
      const p = check(x.studyPackage === 1 ? x.plan : x);
      for (const seed of p.seeds) prepare(p, seed, p.rain[0]);
      if (!active) {
        fill(p, "匯入設定");
        notify("設定已載入，確認後重新運算");
      }
    } catch (e) {
      notify("設定未變更 · " + String(e));
    }
  };
  btn("json", () => download(JSON.stringify(last!.plan), "repeat.json"));
  btn("csv", () => download(csv(last!), "results.csv"));
  const md = () => report(last!.plan, last!.rows, metric(), last!.origin);
  btn("md", () => download(md(), "report.md"));
  btn("bundle", () =>
    download(
      JSON.stringify({
        studyPackage: 1,
        plan: last!.plan,
        csv: csv(last!),
        markdown: md(),
        errors: Array.from(last!.errors),
      }),
      "study-package.json",
    ),
  );
  const clear = () => {
    controller?.abort();
    controller = undefined;
    proposal = undefined;
    el("proposal").textContent = "";
    el("apply").hidden = true;
  };
  async function design(ai: boolean) {
    clear();
    const signal = (controller = new AbortController()).signal;
    const q = el("question").value;
    el("proposal").textContent = "解析中…";
    try {
      if (ai && /^查/.test(q)) {
        if (!last) throw Error("尚無結果");
        const source = last,
          response = await askLocal(prompt(q), signal);
        if (signal.aborted || last !== source) return;
        const { seed, rain, metric, value } = lookup(
          source.plan,
          source.rows,
          q,
          response,
        );
        el("proposal").textContent =
          "查表 · 種子 " +
          seed +
          " / " +
          rain +
          "% · " +
          metrics[metric] +
          " · " +
          (value === null ? "缺少有效資料" : format(value));
        el("metric").value = metric;
        if (rain !== last.plan.rain[0]) el("arm").value = String(rain);
        result();
        return;
      }
      const d = ai
        ? fromModel(q, await askLocal(prompt(q), signal))
        : parseQuestion(q);
      if (signal.aborted) return;
      method = ai ? "本機模型核對指標 · 提示 3" : "規則草稿";
      proposal = d;
      el("proposal").textContent =
        method +
        " · " +
        metrics[d.metric] +
        " · 雨量 " +
        d.rain.join("、") +
        "% · " +
        d.seeds +
        " 種子 × " +
        d.rain.length +
        " 情境 × " +
        d.steps +
        " 步，共 " +
        d.seeds * d.rain.length * d.steps +
        " 步。請先核對。";
      el("apply").hidden = false;
    } catch (e) {
      if (!signal.aborted)
        el("proposal").textContent = String(e) + " 可改用規則或下方設定。";
    }
  }
  btn("apply", () => {
    if (proposal && !active) {
      fill(toPlan(proposal), method);
      el("metric").value = proposal.metric;
      result();
      clear();
    }
  });
  btn("ai", () => design(true));
  btn("rules", () => design(false));
  btn("clear", () => {
    el("question").value = "";
    clear();
  });
  el("question").oninput = clear;
  fill(last?.plan ?? initial, last?.origin);
  refresh();
  controls();
  return () => {
    active?.terminate();
    done();
    controller?.abort();
  };
}
