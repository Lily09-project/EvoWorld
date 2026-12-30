import { DAY } from "./engine.ts";
import type { Frame, Log } from "./session.ts";
import type { Archive } from "./archive.ts";
import {
  contrast,
  familySeries,
  observation,
  ratio,
  speedBins,
  sightBins,
} from "./insightsModel.ts";
import { plot, fmt, type Value } from "./insightsChart.ts";
import "./insights.css";

type Input = Pick<Log, "tick" | "fork" | "config" | "commands"> & {
  worlds: Frame[];
  edits: number;
};
const sides = ["A", "B"];
const metrics = [
  "存活數",
  "食物存量",
  "平均能量",
  "出生率 (%)",
  "死亡率 (%)",
  "獵手數",
  "草食者數",
];
function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
export function openInsights(state: Input, dead: Archive[], host: HTMLElement) {
  const { worlds, config, tick, fork, commands } = state;
  const engine = config.daily
    ? "1.3.0"
    : config.seasonal
      ? "1.2.0"
      : config.ecology
        ? "1.1.0"
        : "1.0.0";
  const all = worlds.map((w, i) => w.animals.concat(dead[i].since()));
  const roots = all[0]
    .filter((a) => !a.parent)
    .map((a) => a.family)
    .sort((a, b) => a - b);
  const paired = worlds.length === 2;
  const last = Math.floor(tick / DAY);
  const model = config.seasonal
    ? "季節生態"
    : config.ecology
      ? "食物鏈"
      : "經典";
  const info =
    model +
    " · 種子 " +
    config.seed +
    (paired ? " · 第 " + fork + " 步分岔" : " · 單島");
  const status = worlds
    .map(
      (w, i) =>
        sides[i] +
        " 降雨 " +
        100 * w.rain +
        "%" +
        (w.done ? " · 止於 " + w.tick + " 步" : ""),
    )
    .join("　");
  const record = commands.map(
    (c) =>
      sides[c.side] +
      " · 第 " +
      c.tick +
      " 步　" +
      (c.kind === "drought"
        ? c.value
          ? "乾旱 10 天"
          : "解除乾旱"
        : c.kind === "corridor"
          ? c.value
            ? "開放陸橋"
            : "關閉陸橋"
          : c.kind === "rain"
            ? "降雨 " + 100 * c.value + "%"
            : (c.kind === "fire"
                ? "野火"
                : c.kind === "feed"
                  ? "補給"
                  : "清除") +
              " (" +
              fmt(c.x) +
              ", " +
              fmt(c.y) +
              ")"),
  );
  host.innerHTML = `<section class="insights"><h2>統計觀察室</h2><p>${info} · 引擎 ${engine}</p>
 <details><summary>干預紀錄 · ${commands.length} 筆</summary><ol>${record.map((x) => "<li>" + x + "</li>").join("")}</ol></details>
 <div class="in-controls">
 <label>完整日<select id="in-window">${[7, 30, 100, 400].map((n) => "<option " + (n === 30 ? "selected" : "") + ' value="' + n + '">近 ' + n + " 天</option>").join("")}</select></label>
 <label>共同祖先<select id="in-family"><option value="0">全島</option>${roots.map((n) => '<option value="' + n + '">家族 #' + n + "</option>").join("")}</select></label>
 <label>趨勢<select id="in-metric">${metrics
   .slice(0, config.ecology ? 7 : 5)
   .map((m, i) => '<option value="' + i + '">' + m + "</option>")
   .join("")}</select></label>
 </div><div id="in-range"></div><canvas width="1600" height="800" role="img" aria-label="統計趨勢圖，數值見下方逐日表"></canvas>
 <input id="in-day" aria-label="同步觀察日" type="range" step="1"><output id="in-readout" aria-live="polite"></output>
 <div class="in-controls"><button id="in-png">圖表 PNG</button><button id="in-csv">數據 CSV</button><button id="in-json">重播 JSON</button></div>
 <div id="in-report"></div></section>`;
  const find = (s: string) => host.querySelector<HTMLElement>("#in-" + s)!;
  const select = (s: string) => find(s) as HTMLSelectElement;
  const canvas = host.querySelector("canvas")!;
  const slider = find("day") as HTMLInputElement;
  const base = "EvoWorld-" + config.seed + "-" + tick;
  find("json").onclick = () =>
    download(
      new Blob(
        [JSON.stringify({ version: 1, engine, config, tick, fork, commands })],
        { type: "application/json" },
      ),
      base + ".json",
    );
  find("png").onclick = () =>
    canvas.toBlob((b) => b && download(b, base + ".png"));
  function render() {
    const range = +select("window").value;
    const first = Math.max(
      0,
      last - range,
      ...worlds.map((w) => w.history[0].day),
    );
    const family = +select("family").value;
    const scope = family ? "家族 #" + family : "全島";
    for (const opt of select("metric").options)
      opt.disabled = !!family && ![0, 3, 4].includes(+opt.value);
    if (select("metric").selectedOptions[0].disabled)
      select("metric").value = "0";
    const metric = +select("metric").value;
    const reports = worlds.map((w, i) => {
      const result = observation(w, all[i], first, last, family);
      const lookup = new Map(result.rows.map((r) => [r.day, r]));
      const days = familySeries(all[i], first, last, family, w).map((r, j) => {
        const row = lookup.get(r.day);
        const measured = j > 0 && r.measured;
        const hunters = row?.hunters;
        const v = [
          r.count,
          row?.food,
          row?.count ? row.energy : null,
          measured ? ratio(100 * r.births, r.initial) : null,
          measured ? ratio(100 * r.deaths, r.initial) : null,
          hunters,
          row && hunters != null ? row.count - hunters : null,
        ];
        return { ...r, row, v };
      });
      const interval = days.slice(1).filter((r) => r.measured);
      return {
        ...result,
        days,
        exposure: interval.reduce((n, r) => n + r.initial, 0),
        births: interval.reduce((n, r) => n + r.births, 0),
        deaths: interval.reduce((n, r) => n + r.deaths, 0),
        n: interval.length,
      };
    });
    const series = reports.map((r) => r.days.map((d) => d.v[metric]));
    const title =
      scope + " · " + metrics[metric] + "　日 " + first + " – " + last;
    find("range").innerHTML =
      `<p>第 ${first} 天末至第 ${last} 天末 · ${last - first} 個完整日。拖曳游標或點圖讀取同一步數。${paired ? "下圖紫線為 B 減 A，金色虛線標示窗內分岔。僅代表本次觀察。" : ""}</p>` +
      worlds
        .map(
          (w, i) =>
            `<div><b>${sides[i]}</b> · 降雨 ${w.rain * 100}% · 第 ${w.tick} 步 · 存活 ${w.animals.length} · 當日 ${w.tick % DAY}/200 步，出生 ${w.births}，死亡 ${w.deaths}${w.done ? (w.animals.length ? " · 已達上限，後續缺測" : " · 已滅絕，之後存活為零，其餘缺測") : ""}</div>`,
        )
        .join("");
    slider.min = String(first);
    slider.max = String(last);
    slider.value = String(last);
    const compare = (v: Value[]) => (paired ? [...v, contrast(v[0], v[1])] : v);
    function draw() {
      const day = +slider.value;
      plot(
        canvas,
        series,
        first,
        day,
        title,
        info + "　" + status,
        fork === null ? null : fork / DAY,
      );
      find("readout").textContent =
        "第 " +
        day +
        " 天 · " +
        day * DAY +
        " 步　" +
        compare(series.map((v) => v[day - first]))
          .map((n, i) => ["A", "B", "B − A"][i] + " " + fmt(n))
          .join("　");
    }
    slider.oninput = draw;
    canvas.onclick = (e) => {
      slider.value = String(
        Math.round(
          first +
            ((last - first) * ((e.offsetX / canvas.clientWidth) * 800 - 65)) /
              685,
        ),
      );
      draw();
    };
    draw();
    const csv = [
      "engine,seed,island,fork_step,tick,window_days,first_day,last_day,scope,trend,period,metric,value,sample",
    ];
    for (const [i, w] of worlds.entries()) {
      for (const [name, value] of Object.entries({
        observed_step: w.tick,
        complete_days: reports[i].n,
        event_end: reports[i].end,
        rain: w.rain,
        done: Number(w.done),
        living: w.animals.length,
        partial_births: w.births,
        partial_deaths: w.deaths,
      })) {
        csv.push(
          [
            engine,
            config.seed,
            sides[i],
            fork,
            tick,
            range,
            first,
            last,
            "全島",
            metrics[metric],
            "目前",
            name,
            value,
            w.animals.length,
          ].join(","),
        );
      }
    }
    type Report = (typeof reports)[number];
    let html = "";
    const cols = ["指標", "A", ...(paired ? ["B", "B − A"] : [])];
    const tr = (cells: string[], tag = "td") =>
      "<tr>" +
      cells.map((c) => "<" + tag + ">" + c + "</" + tag + ">").join("") +
      "</tr>";
    function table(title: string, rows: string[], headers = cols) {
      return (
        "<h3>" +
        title +
        '</h3><div class="in-scroll" tabindex="0" role="region" aria-label="' +
        title +
        '"><table><thead>' +
        tr(headers, "th") +
        "</thead><tbody>" +
        rows.join("") +
        "</tbody></table></div>"
      );
    }
    let aligned = true;
    let available = reports.map(() => true);
    function values(
      period: string,
      label: string,
      data: Value[],
      n: Value[],
      source = scope,
    ) {
      data = data.map((v, i) => (available[i] ? v : null));
      const result = compare(data);
      if (!aligned && paired) result[2] = null;
      result.forEach((v, i) =>
        csv.push(
          [
            engine,
            config.seed,
            ["A", "B", "B-A"][i],
            fork,
            tick,
            range,
            first,
            last,
            source,
            metrics[metric],
            period,
            label,
            v,
            n[i],
          ].join(","),
        ),
      );
      return result.map(fmt);
    }
    type Row = [string, (r: Report) => Value, ((r: Report) => Value)?];
    function summary(section: string, rows: Row[], source = scope) {
      html += table(
        section,
        rows.map(([label, get, sample]) =>
          tr([
            label,
            ...values(
              section,
              label,
              reports.map(get),
              reports.map(sample ?? ((r) => r.n)),
              source,
            ),
          ]),
        ),
      );
    }
    if (!family)
      summary("全島 · 第 " + last + " 天末", [
        ["存活", (r) => r.days.at(-1)!.count, (r) => r.days.at(-1)!.count],
        ...(config.ecology
          ? ([
              ["獵手", (r) => r.days.at(-1)!.v[5], (r) => r.days.at(-1)!.count],
              [
                "草食者",
                (r) => r.days.at(-1)!.v[6],
                (r) => r.days.at(-1)!.count,
              ],
            ] as Row[])
          : []),
        ["平均能量", (r) => r.days.at(-1)!.v[2], (r) => r.days.at(-1)!.count],
        ["食物存量", (r) => r.days.at(-1)!.v[1], () => 1],
      ]);
    aligned = !paired || reports[0].n === reports[1].n;
    available = reports.map((r) => r.n > 0);
    summary(scope + " · 完整日平均每日率", [
      ["完整觀測日", (r) => r.n],
      ["各日日初存活合計", (r) => r.exposure],
      ["出生", (r) => r.births],
      ["死亡", (r) => r.deaths],
      [
        "出生率 (%)",
        (r) => ratio(100 * r.births, r.exposure),
        (r) => r.exposure,
      ],
      [
        "死亡率 (%)",
        (r) => ratio(100 * r.deaths, r.exposure),
        (r) => r.exposure,
      ],
    ]);
    html +=
      "<p>事件總數 ÷ 各日日初存活合計。百分比差以百分點表示。— 表示缺測或分母為零。</p>";
    if (!family)
      summary("全島 · 完整日食物流量", [
        ["新增", (r) => r.totals.added],
        ["攝食", (r) => r.totals.eaten],
        [
          config.seasonal ? "人工移除及野火" : "人工移除",
          (r) => r.totals.removed,
        ],
        ["循環再生", (r) => r.totals.recycled],
      ]);
    const valid = reports.map((r) => r.end >= r.start);
    aligned = !paired || reports[0].end === reports[1].end;
    available = valid;
    const deathSample = (r: Report) => r.details.deaths;
    const eligible = (r: Report) => r.details.reproduction.eligible;
    html +=
      "<p>死因與繁殖按事件計算，含提前終止當日已觀察的步數。" +
      reports
        .map(
          (r, i) =>
            sides[i] +
            " " +
            (valid[i] ? r.start + "–" + r.end + " 步" : "視窗前已結束"),
        )
        .join(" · ") +
      "</p>";
    if (paired && reports[0].end !== reports[1].end)
      html +=
        "<p>兩島觀測期間不同。可用趨勢圖游標對照相同日末，以下摘要顯示各島最後可用的樣本。</p>";
    summary(scope + " · 死因與繁殖", [
      ["死亡合計", deathSample, deathSample],
      ["遭捕食", (r) => r.details.captured, deathSample],
      ["耗盡", (r) => r.details.starved, deathSample],
      ["壽終", (r) => r.details.aged, deathSample],
      ["平均壽命 (日)", (r) => r.details.life, deathSample],
      ["達齡成員", eligible, eligible],
      ["有子代的親代", (r) => r.details.reproduction.success, eligible],
      ["仍在觀察", (r) => r.details.reproduction.observing, eligible],
      ["繁殖成功率 (%)", (r) => r.details.reproduction.rate, eligible],
    ]);
    html +=
      "<p>壽命按死亡者平均。期間內曾存活且達齡的成員中，至少產下一名子代即計成功一次。獵手需滿 5 日，其他需滿 3 日。</p>";
    const live = (r: Report) => r.details.survivors;
    html +=
      "<h3>" +
      scope +
      " · 末次可用時點的性狀</h3><p>遺傳速度與實際移動速度不同。分箱含左端，最後一箱也含右端。條長共用同一人數尺度。</p>";
    for (const [key, edges] of [
      ["speed", speedBins],
      ["sight", sightBins],
    ] as const) {
      const name = key === "speed" ? "遺傳速度" : "感知半徑";
      const peak = Math.max(1, ...reports.flatMap((r) => r.details[key]));
      html += table(
        name,
        edges.slice(1).map((hi, j) => {
          const label = edges[j] + "–" + hi;
          const data = reports.map((r) => r.details[key][j]);
          return tr([
            label,
            ...values(name, label, data, reports.map(live)).map((v, i) =>
              i < data.length
                ? '<span class="in-bar" style="width:' +
                  Math.round((data[i] / peak) * 60) +
                  '%"></span>' +
                  v
                : v,
            ),
          ]);
        }),
      );
    }
    html +=
      "<p>按物種計算速度、感知、轉向與繁殖門檻的精確組合。神經權重另列。世代差值取存活子代減親代的中位數。</p>";
    for (const key of ["diversity", "generations"] as const) {
      const names = new Set(
        reports.flatMap((r) => r.details[key].map((x) => x.name)),
      );
      for (const name of names) {
        if (key === "diversity") {
          const g = (r: Report) =>
            r.details.diversity.find((x) => x.name === name);
          const n = (r: Report) => g(r)?.n ?? 0;
          summary(name + " · 多樣性", [
            ["樣本", n, n],
            ["四性狀組合", (r) => g(r)?.types, n],
            ["組合占比 (%)", (r) => g(r)?.percent, n],
            ["權重組合", (r) => g(r)?.networks, n],
          ]);
        } else {
          const g = (r: Report) =>
            r.details.generations.find((x) => x.name === name);
          const n = (r: Report) => g(r)?.n ?? 0;
          summary(name, [
            ["樣本", n, n],
            ["速度中位數", (r) => g(r)?.speed, n],
            ["親子速度差", (r) => g(r)?.speedDiff, n],
            ["感知中位數", (r) => g(r)?.sight, n],
            ["親子感知差", (r) => g(r)?.sightDiff, n],
          ]);
        }
      }
    }
    aligned = true;
    available = reports.map(() => true);
    const daily = reports[0].days.map(({ day }, j) => {
      const days = reports.map((r) => r.days[j]);
      const sample = days.map((d) => d.count);
      const row = [String(day)];
      for (const k of family
        ? [0, 3, 4]
        : config.ecology
          ? [0, 1, 2, 3, 4, 5, 6]
          : [0, 1, 2, 3, 4]) {
        const data = values(
          String(day),
          metrics[k],
          days.map((d) => d.v[k]),
          k === 3 || k === 4 ? days.map((d) => d.initial) : sample,
        );
        if (k === metric) row.push(...data);
      }
      for (const key of ["initial", "births", "deaths"] as const)
        values(
          String(day),
          key,
          days.map((d) => (j && d.measured ? d[key] : null)),
          days.map((d) => d.initial),
        );
      if (!family)
        for (const key of ["added", "eaten", "removed", "recycled"] as const)
          values(
            String(day),
            key,
            days.map((d) => (j ? d.row?.[key] : null)),
            sample,
          );
      return tr(row);
    });
    html +=
      "<details><summary>逐日明細 · " +
      metrics[metric] +
      "</summary>" +
      table(title, daily, ["日", ...cols.slice(1)]) +
      "</details>";
    find("report").innerHTML = html;
    find("csv").onclick = () =>
      download(
        new Blob(["\uFEFF" + csv.join("\r\n")], {
          type: "text/csv;charset=utf-8",
        }),
        base + ".csv",
      );
  }
  for (const key of ["family", "metric", "window"])
    select(key).onchange = render;
  render();
}
