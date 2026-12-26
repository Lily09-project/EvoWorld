import "./studio.css";
import {
  initial,
  levels,
  jobs,
  windows,
  denominator,
  engineVersion,
  statistics,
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
import {
  rowKey,
  listStudies,
  saveRows,
  forget,
  type RecordSet,
} from "./studyStore.ts";
function matrix(p: Plan) {
  return levels(p)
    .flatMap((rate) => p.rain.map((r) => "雨 " + r + "% × 突變 " + rate + "%"))
    .join("、");
}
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
 ${field("count", "起始隻數") + field("steps", "每次步數") + field("mutation", "起始突變率 %") + field("mutation2", "高突變率 %（可留空）") + field("switchAt", "干預步")}</div>
 <div class="stline">${field("rain", "雨量 % · 第一項為對照", "text") + field("seeds", "相同種子清單", "text")}</div>
 <div class="stline"><button id="sreset">重設</button><button id="sdual">雙因子範例</button><button id="seight">八情境</button><button id="sthirty">30 組種子</button><button id="simport">匯入設定</button><input id="sfile" type="file" accept=".json" hidden><button id="sconfig">下載設定</button></div>
 <details id="seditor"><summary>初始世界與個體模板</summary><div id="sworld"></div></details>
 </fieldset>
 <article><label><input type="checkbox" id="spersist">保留完成列到此裝置</label><div class="stline"><label>已儲存的研究<select id="srecords"></select></label><button id="sload">載入紀錄</button><button id="sforget">刪除紀錄</button><button id="slist">重新整理清單</button><button id="srescue" hidden>匯出無法讀取的紀錄</button></div><p role="status" id="sstorage"></p><strong id="scost"></strong><p id="sstatus" role="status"></p><progress value="0" max="1"></progress>
 <div class="stline"><button id="srun" class="primary">確認並執行</button><button id="scancel" disabled>取消</button><button id="sresume">重試或接續</button><button id="sold">切換前次報告</button></div></article>
 <article id="soutput" hidden><h3>02　配對結果</h3><small id="scontext"></small>
 <div class="stline"><label>實驗雨量<select id="sarm"></select></label><label>突變率<select id="srate"></select></label><label>指標<select id="smetric">${Object.entries(
   metrics,
 )
   .map(([k, v]) => option(k, v))
   .join("")}</select></label></div>
 <div id="scells" class="stscroll"></div><div id="sreport"></div>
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
      ...(el("mutation2").value !== "" || el("mutation2").validity.badInput
        ? { mutation2: el("mutation2").valueAsNumber }
        : {}),
      count: el("count").valueAsNumber,
      switchAt: el("switchAt").valueAsNumber,
      edits: ed.get(),
    });
  const update = () => {
    el("run").disabled = true;
    try {
      const p = read(),
        n = jobs(p).length;
      el("cost").textContent =
        n +
        " 次 · " +
        (n * p.steps).toLocaleString("zh-TW") +
        " 步 · " +
        p.rain[0] +
        "% 對照 → " +
        p.rain.slice(1).join(" / ") +
        "% · 突變率從起始生效，雨量從第 " +
        p.switchAt +
        " 步生效 · " +
        p.seeds.length +
        " 個種子 · " +
        matrix(p);
      el("run").disabled = !!active;
    } catch (e) {
      el("cost").textContent = String(e);
    }
    if ((el("editor") as unknown as HTMLDetailsElement).open) ed.refresh();
  };
  const ed = editor(el("world"), read, update);
  let lastModel: Plan["model"] = initial.model;
  el("model").onchange = () => {
    const model = el("model").value as Plan["model"];
    if (model !== lastModel) {
      el("model").value = lastModel;
      try {
        const before = read(),
          bad = before.edits.filter((e) => {
            try {
              const candidate = check({ ...before, model, edits: [e] });
              for (const seed of candidate.seeds)
                prepare(candidate, seed, candidate.rain[0]);
              return false;
            } catch {
              return true;
            }
          });
        if (bad.length) {
          if (
            !confirm(
              "以下編輯無法沿用。確定會先下載原設定副本，再移除不相容編輯；取消會保留原模型。\n" +
                bad.map((e) => e.tool + " 格 " + e.cell).join("、"),
            )
          )
            return;
          download(JSON.stringify(before), "before-model-change.json");
          ed.set(before.edits.filter((e) => !bad.includes(e)));
        }
        lastModel = model;
        el("model").value = model;
      } catch (err) {
        notify(String(err));
      } finally {
        update();
      }
    }
  };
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
    lastModel = p.model;
    el("mutation2").value = String(p.mutation2 ?? "");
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
      "mutation",
      "end",
      "n500",
      "n2000",
      "nFast",
      "nSlow",
      "version",
    ] as const;
    return [
      "seed,rain,status," +
        keys.join(",") +
        ",den_population,den_births,den_extinct,den_speed,den_survival,den_fertility,den_offspring,den_fast,den_slow,window_survival,window_fertility,window_offspring,window_fast,window_slow,engine,controlRain",
      ...jobs(e.plan).map((v) => {
        const { rain, seed } = v;
        const row = e.rows.find((a) => rowKey(a) === rowKey(v));
        return [
          seed,
          rain,
          row ? "ok" : e.errors.has(rowKey(v)) ? "failed" : "incomplete",
          ...keys.map(
            (k) =>
              row?.[k] ??
              (k === "mutation"
                ? v.mutation
                : k === "version"
                  ? e.plan.version
                  : k === "end"
                    ? e.plan.steps
                    : ""),
          ),
          ...Object.keys(metrics).map((m) =>
            row ? denominator(row, m as Metric) : "",
          ),
          500,
          500,
          2000,
          500,
          500,
          engineVersion,
          e.plan.rain[0],
        ].join(",");
      }),
    ].join("\n");
  };
  const result = () => {
    if (!last) return;
    const { plan: p, rows, errors, origin } = last;
    const r = Number(el("arm").value),
      m = metric();
    const rate =
        el("rate").value === "interaction"
          ? "interaction"
          : Number(el("rate").value),
      dual = rate === "interaction";
    const { data, label, details, limitation, largest } = summary(
      p,
      rows,
      r,
      m,
      rate,
    );
    const value = (rain: number, mutation: number, seed: number) => {
      const v = { seed, rain, mutation },
        row = rows.find((a) => rowKey(a) === rowKey(v));
      if (!row) return errors.has(rowKey(v)) ? "失敗" : "未完成";
      return (
        '<button data-at="' +
        [seed, rain, mutation].join(",") +
        '">' +
        (row[m] === null ? "資料不足" : format(row[m])) +
        " · n=" +
        denominator(row, m) +
        "</button>"
      );
    };
    el("cells").innerHTML =
      "<p>" +
      windows[m] +
      " · n 為各列有效分母</p><table><thead><tr><th>突變率</th><th>雨量</th><th>有效列</th><th>平均</th><th>四分位</th></tr></thead><tbody>" +
      levels(p)
        .flatMap((mutation) =>
          p.rain.map((rain) => {
            const xs = rows
              .filter(
                (a) =>
                  a.rain === rain && a.mutation === mutation && a[m] !== null,
              )
              .map((a) => a[m]!);
            const s = statistics(xs);
            return (
              "<tr><td>" +
              mutation +
              "%</td><td>" +
              rain +
              "%</td><td>" +
              xs.length +
              "</td><td>" +
              format(s?.mean ?? null) +
              "</td><td>" +
              (s
                ? [s.q1, s.median, s.q3].map(format).join(" / ")
                : "資料不足") +
              "</td></tr>"
            );
          }),
        )
        .join("") +
      "</tbody></table>";
    const scale = Math.max(0.00001, ...data.map((v) => Math.abs(v.diff ?? 0)));
    el("context").textContent =
      p.version +
      " · " +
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
      (largest
        ? '<button data-at="' +
          [largest.seed, r, dual ? p.mutation2 : rate].join(",") +
          '">重播最大差異種子</button>'
        : "") +
      '</p><p>比例範圍 0～1。區間以種子為單位固定重抽 10,000 次。早期滅絕保留零族群，速度均值留空。漂變及初始組成也可能影響差異，建議再換一批種子。</p><div class="stscroll"><table><thead><tr><th>種子</th>' +
      (dual
        ? "<th>低突變率差</th><th>高突變率差</th><th>四格原值（依低、高，各列對照與實驗）</th>"
        : "<th>對照</th><th>實驗</th>") +
      "<th>差值</th><th>負 ← 0 → 正</th></tr></thead><tbody>" +
      data
        .map(
          ({ seed, a, b, diff }) =>
            "<tr><td>" +
            seed +
            "</td>" +
            (dual
              ? "<td>" +
                format(a) +
                "</td><td>" +
                format(b) +
                "</td><td>" +
                levels(p)
                  .flatMap((u) => [p.rain[0], r].map((t) => value(t, u, seed)))
                  .join(" ") +
                "</td>"
              : "<td>" +
                value(p.rain[0], rate, seed) +
                "</td><td>" +
                value(r, rate, seed) +
                "</td>") +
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
      "<table><thead><tr><th>種子</th><th>雨量</th><th>突變率</th><th>實停 / 截止</th><th>期末</th><th>出生</th><th>滅絕</th><th>未滿 500 步</th><th>有效 500 / 2,000</th></tr></thead><tbody>" +
      rows
        .map(
          (a) =>
            "<tr><td>" +
            a.seed +
            "</td><td>" +
            a.rain +
            "%</td><td>" +
            a.mutation +
            "%</td><td>" +
            a.tick +
            " / " +
            a.end +
            "</td><td>" +
            a.population +
            "</td><td>" +
            a.births +
            "</td><td>" +
            a.extinct +
            "</td><td>" +
            a.partial +
            "</td><td>" +
            a.n500 +
            " / " +
            a.n2000 +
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
    const [seed, rain, mutation] = at.split(",").map(Number);
    done = inspect(el("replay"), last.plan, seed, rain, mutation);
    el("replay").scrollIntoView({ block: "start" });
  };
  const refresh = () => {
    done();
    el("replay").replaceChildren();
    el("output").hidden = !last;
    if (last) {
      el("rate").innerHTML =
        (last.plan.mutation2 ? option("interaction", "交互作用") : "") +
        levels(last.plan)
          .map((v) => option(v, v + "%"))
          .join("");
      el("arm").innerHTML = last.plan.rain
        .slice(1)
        .map((r) => option(r, r + "%"))
        .join("");
      result();
    }
  };
  el("rate").onchange =
    el("arm").onchange =
    el("metric").onchange =
      () => {
        done();
        el("replay").replaceChildren();
        result();
      };
  const controls = () => {
    el("persist").disabled =
      el("load").disabled =
      el("forget").disabled =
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

  let records: RecordSet[] = [],
    unreadable: unknown[] = [];
  function storageFail() {
    el("storage").textContent =
      "無法儲存，請檢查瀏覽器權限及空間。可下載研究包保留目前結果。";
  }
  async function reload() {
    try {
      ({ records, unreadable } = await listStudies());
      el("rescue").hidden = !unreadable.length;
      if (unreadable.length)
        el("storage").textContent =
          "有 " +
          unreadable.length +
          " 份紀錄來自其他版本或已損壞，未列入清單，也不會刪除。可匯出原始資料備份。";
      el("records").innerHTML =
        records
          .map(({ plan: p, rows }, i) =>
            option(
              i,
              i +
                1 +
                " · " +
                p.model +
                " · " +
                p.steps +
                " 步 · 種子 " +
                p.seeds[0] +
                " 起 · " +
                rows.length +
                "/" +
                jobs(p).length +
                " 列 · " +
                matrix(p),
            ),
          )
          .join("") || option("", "尚無紀錄");
    } catch {
      storageFail();
    }
  }
  btn("list", reload);
  btn("rescue", () =>
    download(JSON.stringify(unreadable, null, 2), "study-unreadable.json"),
  );
  btn("load", () => {
    const v = records[Number(el("records").value)];
    if (active || !v) return;
    previous = last;
    last = {
      ...v,
      rows: v.rows.slice(),
      origin: "本機紀錄",
      errors: new Map(),
    };
    fill(v.plan, last.origin);
    el("persist").checked = true;
    refresh();
    controls();
    notify(
      "已載入 " +
        v.rows.length +
        " 列，可接續未完成的研究" +
        (v.lost ? "。另有 " + v.lost + " 列損壞，接續時會重新計算" : ""),
    );
  });
  btn("forget", async () => {
    const v = records[Number(el("records").value)];
    if (!active && v && confirm("刪除此研究紀錄？")) {
      try {
        await forget(v.plan);
        await reload();
      } catch {
        storageFail();
      }
    }
  });
  void reload();
  const stop = (msg: string) => {
    if (el("persist").checked) void reload();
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
    el("storage").textContent = "";
    e.errors.clear();
    const list = jobs(plan).filter(
      (v) => !e.rows.some((r) => rowKey(v) === rowKey(r)),
    );
    const w = (active = worker());
    controls();
    refresh();
    meter.max = jobs(plan).length;
    const next = () => {
      meter.value = e.rows.length + e.errors.size;
      let v = list.shift();
      while (v && e.rows.some((a) => rowKey(a) === rowKey(v!)))
        v = list.shift();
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
          "% · 突變率 " +
          v.mutation +
          "%",
      );
      const cell = v;
      w.onmessage = async ({ data }) => {
        if (active !== w) return;
        if (data.error) e.errors.set(rowKey(cell), data.error);
        else {
          e.rows.push(data.row);
          if (el("persist").checked) {
            try {
              const merged = await saveRows(plan, e.rows);
              if (active !== w) return;
              e.rows = merged;
            } catch {
              if (active !== w) return;
              storageFail();
              el("persist").checked = false;
            }
          }
        }
        next();
      };
      w.onerror = () => {
        if (active === w) stop("運算中斷，已完成列可接續");
      };
      w.postMessage({ ...cell, plan });
    };
    if (el("persist").checked)
      saveRows(plan, e.rows)
        .then((rows) => {
          if (active !== w) return;
          e.rows = rows;
          next();
        })
        .catch(() => {
          if (active !== w) return;
          storageFail();
          el("persist").checked = false;
          next();
        });
    else next();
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
  btn("dual", () => fill({ ...initial, mutation: 4, mutation2: 8 }));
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
      const p = check([1, 2].includes(x.studyPackage) ? x.plan : x);
      for (const seed of p.seeds) prepare(p, seed, p.rain[0]);
      if (!active) {
        if (
          !confirm(
            "設定差異預覽（僅載入設定，結果需重新運算）\n" +
              (x.engine === engineVersion ? engineVersion : "舊版或不同引擎") +
              " · " +
              p.version +
              " → " +
              initial.version +
              "\n目前 " +
              el("cost").textContent +
              "\n匯入 " +
              p.model +
              " · " +
              p.steps +
              " 步 · " +
              p.count +
              " 隻 · 干預 " +
              p.switchAt +
              " · " +
              p.edits.length +
              " 筆編輯 · 種子 " +
              p.seeds.join(",") +
              " · " +
              matrix(p),
          )
        )
          return;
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
        studyPackage: 2,
        engine: engineVersion,
        summary: matrix(last!.plan),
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
        const { seed, rain, metric, value, mutation, n } = lookup(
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
          "突變率 " +
          mutation +
          "% · " +
          metrics[metric] +
          " · " +
          windows[metric] +
          " · n=" +
          (n ?? "—") +
          " · " +
          (value === null ? "缺少有效資料" : format(value));
        el("metric").value = metric;
        el("rate").value = String(mutation);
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
        d.rain.length * (d.mutations?.length ?? 1) +
        " 情境 × " +
        d.steps +
        " 步，共 " +
        d.seeds * d.rain.length * (d.mutations?.length ?? 1) * d.steps +
        " 步。" +
        matrix(toPlan(d)) +
        (d.confirmSteps ? "。請確認步數，預設 2000 步。" : "。請先核對。");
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
    active = undefined;
    done();
    controller?.abort();
  };
}
