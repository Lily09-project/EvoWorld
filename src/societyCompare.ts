import { DAY } from "./engine.ts";
import type { Trial } from "./society.ts";
import type { Species } from "./ecology.ts";
import { causeLabels, speciesLabels, type Cause } from "./extinction.ts";
import { lineChart } from "./lineChart.ts";
import {
  armLabels,
  arms,
  compare,
  csv,
  enabledBy,
  enough,
  habitats,
  jobs,
  lossSummary,
  survival,
  together,
  type Arm,
  type Habitat,
  type Row,
} from "./societyStudy.ts";

type Table = ReturnType<typeof compare>;
type Entry = Table[number];
const one = (n: number) =>
  n.toLocaleString("zh-TW", { maximumFractionDigits: 1 });
const signed = (n: number) =>
  (n > 0 ? "+" : n < 0 ? "−" : "") + one(Math.abs(n));
const verdicts = {
  longer: "共存較久",
  shorter: "較早失去物種",
  unclear: "看不出差別",
  few: `種子不足 ${enough} 個，不判讀`,
};
const groupNames = { shorter: "變短", longer: "變久", same: "相同" };
type Group = keyof typeof groupNames;
const names = (list: Entry[]) => list.map((t) => armLabels[t.arm]).join("、");

function headline(table: Table, ticks: number) {
  const base = table.find((t) => t.arm === "none");
  if (!base) return "";
  const by = (v: Entry["verdict"]) =>
    table.filter((t) => t.arm !== "none" && t.verdict === v);
  const parts = [
    `原始行為下，${base.known} 個種子有 ${base.lasted} 個的草食者與獵手共存到第 ${ticks / DAY} 天。`,
  ];
  if (by("shorter").length)
    parts.push(`${names(by("shorter"))}會較早失去物種。`);
  if (by("longer").length) parts.push(`${names(by("longer"))}共存較久。`);
  if (by("unclear").length) parts.push(`${names(by("unclear"))}看不出差別。`);
  if (by("few").length) parts.push(`種子不足 ${enough} 個，只列數字，不判讀。`);
  return parts.join("");
}
// Every seed counts once, however many animals it held.
const perSeed = (rows: Row[], read: (r: Row) => number | null) => {
  const values = rows.map(read).filter((v) => v !== null);
  return values.length
    ? values.reduce((s, v) => s + v, 0) / values.length
    : null;
};
const rates: [string, (r: Row) => number | null, number][] = [
  [
    "每隻獵手每 10 天捕獲",
    ({ species: s }) =>
      s.hunter.lived ? (10 * s.grazer.deaths.hunted) / s.hunter.lived : null,
    2,
  ],
  [
    "每隻獵手每 10 天生育",
    ({ species: s }) =>
      s.hunter.lived ? (10 * s.hunter.births) / s.hunter.lived : null,
    2,
  ],
  [
    "每隻獵手每 10 天餓死",
    ({ species: s }) =>
      s.hunter.lived ? (10 * s.hunter.deaths.energy) / s.hunter.lived : null,
    2,
  ],
  [
    "每隻草食者每 10 天生育",
    ({ species: s }) =>
      s.grazer.lived ? (10 * s.grazer.births) / s.grazer.lived : null,
    2,
  ],
  ["平均草食者隻數", (r) => (DAY * r.species.grazer.lived) / r.tick, 1],
  ["平均獵手隻數", (r) => (DAY * r.species.hunter.lived) / r.tick, 1],
];

export function comparePanel(
  root: HTMLElement,
  download: (data: string, name: string) => void,
  open: (trial: Trial) => void,
) {
  root.innerHTML = `<p>同一個種子分別套用不同策略，看草食者與獵手能共存多久。每個種子都和自己的原始行為比較。</p>
 <div class="so-filters"><label>環境<select id="soHabitat">${Object.entries(
   habitats,
 )
   .map(([k, v]) => `<option value="${k}">${v}</option>`)
   .join("")}</select></label>
 <label>資料<select id="soSource"><option value="saved">已算好的 30 個種子 · 50 天</option><option value="own" disabled>自己算的結果</option></select></label></div>
 <details id="soRun"><summary>用自己的種子重算</summary>
 <form id="soForm"><fieldset><legend>重算條件</legend>
 <label>起始種子<input type="number" required min="1" max="2147483000" name="seed" value="2048"></label>
 <label>種子數<select name="count"><option>5</option><option>10</option><option selected>20</option><option>30</option></select></label>
 <label>觀察窗<select name="ticks"><option value="1000">5 天</option><option value="4000">20 天</option><option value="10000" selected>50 天</option></select></label></fieldset>
 <fieldset><legend>要和原始行為比較的策略</legend>${arms
   .filter((a) => a !== "none")
   .map(
     (a) =>
       `<label><input type="checkbox" name="arm" value="${a}" checked>${armLabels[a]}</label>`,
   )
   .join("")}</fieldset>
 <button type="submit" id="soStart">開始計算</button><button type="button" id="soStop" hidden>停止，保留已完成的種子</button>
 <progress value="0" max="1" hidden aria-label="計算進度"></progress></form></details>
 <p role="status" id="soStatus">載入已算好的結果…</p>
 <div id="soOutput"></div>`;
  const find = <T extends HTMLElement>(id: string) =>
    root.querySelector<T>("#" + id)!;
  const habitat = find<HTMLSelectElement>("soHabitat"),
    source = find<HTMLSelectElement>("soSource"),
    form = find<HTMLFormElement>("soForm"),
    start = find<HTMLButtonElement>("soStart"),
    stop = find<HTMLButtonElement>("soStop"),
    status = find("soStatus"),
    output = find("soOutput"),
    meter = root.querySelector("progress")!;
  let saved: Row[] = [],
    own: Row[] = [],
    chosen: Arm | undefined,
    group: Group = "shorter",
    workers: Worker[] = [];

  function draw() {
    const rows = (source.value === "own" ? own : saved).filter(
      (r) => r.habitat === habitat.value,
    );
    if (!rows.length) {
      output.innerHTML =
        source.value === "own" ? "<p>這個環境還沒有自己算的結果。</p>" : "";
      return;
    }
    const table = compare(rows),
      ticks = rows[0].ticks;
    const others = table.filter((t) => t.arm !== "none");
    if (!others.some((t) => t.arm === chosen))
      chosen = (
        others.find((t) => t.verdict === "shorter" || t.verdict === "longer") ??
        others[0]
      )?.arm;
    output.innerHTML = `<p class="so-lead">${headline(table, ticks)}</p>
 <table class="so-table"><thead><tr><th scope="col">策略</th><th scope="col">兩物種共存到第 ${ticks / DAY} 天</th><th scope="col">與原始行為相比</th></tr></thead><tbody>${table
   .map((t) => {
     return `<tr${t.arm === chosen ? ' class="on"' : ""}><th scope="row">${
       t.arm === "none"
         ? armLabels.none
         : `<button type="button" data-arm="${t.arm}" aria-pressed="${t.arm === chosen}">${armLabels[t.arm]}</button>`
     }</th><td>${t.lasted} / ${t.known}<span class="so-meter"><i style="width:${t.known ? (100 * t.lasted) / t.known : 0}%"></i></span></td><td>${
       t.arm === "none"
         ? "比較基準"
         : `<strong>${verdicts[t.verdict]}</strong><small>${t.pairs.length ? `<span>較久 ${t.longer}</span> <span>較短 ${t.shorter}</span> <span>相同 ${t.same}</span>` : "沒有可比較的種子"}</small>`
     }</td></tr>`;
   })
   .join("")}</tbody></table>
 ${chosen ? `<section id="soDetail" aria-label="${armLabels[chosen]}的細節"></section>` : ""}
 <details class="so-method"><summary>怎麼比較、有哪些限制</summary>
 <p>共存天數是草食者與獵手都還在的天數，最多算到觀察窗結束。平均相差是同一個種子相減後的平均，少數種子的大幅變化就能拉動它，所以不拿來判讀。</p>
 <p>判讀看的是方向：有差別的種子裡，變久和變短的個數是否明顯不均（精確符號檢定，同一環境的多個策略以 Holm 法一起校正，門檻 5%）。「看不出差別」不等於沒有影響，也可能是種子不夠多。</p>
 <p>達到隻數上限而提早停止的場次不列入。結果只適用於這個模型的規則與參數，不能推論真實生態。</p></details>
 <p><button type="button" id="soCsv">下載逐場結果 CSV</button></p>`;
    output.querySelectorAll<HTMLButtonElement>("[data-arm]").forEach((b) => {
      b.onclick = () => {
        chosen = b.dataset.arm as Arm;
        draw();
        output.querySelector<HTMLElement>(`[data-arm="${chosen}"]`)!.focus();
      };
    });
    output.querySelector<HTMLElement>("#soCsv")!.onclick = () =>
      download(csv(rows), `society-${habitat.value}-${ticks}.csv`);
    if (chosen) detail(table, rows, ticks);
  }

  function detail(table: Table, rows: Row[], ticks: number) {
    const arm = chosen!,
      box = output.querySelector<HTMLElement>("#soDetail")!;
    const base = rows.filter((r) => r.arm === "none"),
      mine = rows.filter((r) => r.arm === arm);
    const t = table.find((e) => e.arm === arm)!;
    const show = (v: number | null, digits: number) =>
      v === null ? "—" : v.toFixed(digits);
    box.innerHTML = `<h3>${armLabels[arm]}</h3>
 <p>和自己的原始行為相比，${t.pairs.length} 個種子中有 ${t.longer} 個共存較久、${t.shorter} 個較短、${t.same} 個相同${t.difference === null ? "" : `，平均相差 ${signed(t.difference)} 天`}。</p>
 <h4>還有幾成種子維持共存</h4><div id="soCurve"></div>
 <h4>滅絕分析</h4>${(["hunter", "grazer"] as Species[]).map((s) => lossText(mine, base, s)).join("")}
 <table class="so-rates"><thead><tr><th scope="col">全程平均</th><th scope="col">原始行為</th><th scope="col">${armLabels[arm]}</th></tr></thead><tbody>${rates
   .map(
     ([label, read, digits]) =>
       `<tr><th scope="row">${label}</th><td>${show(perSeed(base, read), digits)}</td><td>${show(perSeed(mine, read), digits)}</td></tr>`,
   )
   .join("")}</tbody></table>
 <div id="soSeeds"></div>`;
    const line = (list: Row[]) => survival(list, ticks);
    lineChart(box.querySelector("#soCurve")!, {
      label: "維持共存的種子比例",
      days: ticks / DAY,
      max: 1,
      ticks: [0, 0.5, 1],
      show: (v) => Math.round(v * 100) + "%",
      series: [
        { name: armLabels.none, color: "--so-base", values: line(base) },
        { name: armLabels[arm], color: "--so-arm", values: line(mine) },
      ],
    });
    const seeds = box.querySelector<HTMLElement>("#soSeeds")!;
    seeds.innerHTML = seedList(t, mine, ticks);
    seeds.onclick = (e) => {
      const b = (e.target as HTMLElement).closest("button");
      if (b?.dataset.group) {
        group = b.dataset.group as Group;
        seeds.innerHTML = seedList(t, mine, ticks);
        seeds.querySelector<HTMLElement>(`[data-group="${group}"]`)!.focus();
      }
      if (b?.dataset.seed)
        open({
          seed: Number(b.dataset.seed),
          habitat: habitat.value as Habitat,
          ticks,
          enabled: enabledBy(arm),
        });
    };
  }
  function lossText(mine: Row[], base: Row[], species: Species) {
    const s = lossSummary(mine, species),
      before = lossSummary(base, species)?.count ?? 0,
      name = speciesLabels[species];
    if (!s)
      return `<p><strong>${name}</strong>：${mine.length} 個種子都沒有消失（原始行為 ${before} 個）。</p>`;
    const total = Object.values(s.deaths).reduce((a, b) => a + b, 0);
    const causes = (Object.keys(causeLabels) as Cause[])
      .filter((k) => s.deaths[k])
      .sort((a, b) => s.deaths[b] - s.deaths[a])
      .map(
        (k) => `${causeLabels[k]} ${Math.round((100 * s.deaths[k]) / total)}%`,
      )
      .join("、");
    return `<p><strong>${name}</strong>：${s.runs} 個種子中有 ${s.count} 個消失（原始行為 ${before} 個），時間中位數第 ${one(s.middle)} 天。消失前十天平均剩 ${one(s.start)} 隻，之後平均只出生 ${one(s.births)} 隻，其中 ${s.childless} 個種子完全沒有出生。這段期間的死因：${causes}。</p>`;
  }
  // The seeds behind the counts, so a difference can be traced to its runs.
  function seedList(t: Entry, mine: Row[], ticks: number) {
    if (!t.pairs.length) return "";
    const groups = {
      shorter: t.pairs.filter((p) => p.diff < 0),
      longer: t.pairs.filter((p) => p.diff > 0),
      same: t.pairs.filter((p) => !p.diff),
    };
    if (!groups[group].length)
      group = groups.shorter.length
        ? "shorter"
        : groups.longer.length
          ? "longer"
          : "same";
    const rows = new Map(mine.map((r) => [r.seed, r]));
    const when = (tick: number) =>
      tick === ticks ? "共存到最後" : `第 ${one(tick / DAY)} 天失去物種`;
    return `<h4>追查差異來自哪些種子</h4><div class="tabs so-groups">${(
      Object.keys(groups) as Group[]
    )
      .map(
        (k) =>
          `<button type="button" data-group="${k}" class="${k === group ? "on" : ""}" aria-pressed="${k === group}"${groups[k].length ? "" : " disabled"}>${groupNames[k]} ${groups[k].length}</button>`,
      )
      .join("")}</div><ul class="so-seeds">${groups[group]
      .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff) || a.seed - b.seed)
      .map(
        (p) =>
          `<li><span>種子 ${p.seed} · ${p.diff ? `相差 ${signed(p.diff)} 天` : "沒有差別"} · ${rows.get(p.seed)!.outcome}<small>${armLabels[t.arm]}：${when(p.b)}　原始行為：${when(p.a)}</small></span><button type="button" data-seed="${p.seed}">追查這一場</button></li>`,
      )
      .join("")}</ul>`;
  }

  function finish(message: string) {
    for (const w of workers) w.terminate();
    workers = [];
    start.hidden = false;
    stop.hidden = meter.hidden = true;
    status.textContent = message;
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    const data = new FormData(form),
      first = Number(data.get("seed")),
      count = Number(data.get("count")),
      ticks = Number(data.get("ticks")),
      place = habitat.value as Habitat;
    const list: Arm[] = ["none", ...(data.getAll("arm") as Arm[])];
    if (list.length < 2) {
      status.textContent = "請至少選一個策略。";
      return;
    }
    const seeds = Array.from({ length: count }, (_, i) => first + i);
    const work = jobs(place, seeds, list, ticks),
      done: Row[] = [],
      began = performance.now();
    let next = 0;
    start.hidden = true;
    stop.hidden = meter.hidden = false;
    meter.value = 0;
    status.textContent = `計算中，共 ${work.length} 場。`;
    // Only seeds finished under every strategy can be compared fairly.
    const keep = () => {
      const complete = seeds.filter(
        (seed) => done.filter((r) => r.seed === seed).length === list.length,
      );
      own = done
        .filter((r) => complete.includes(r.seed))
        .sort(
          (a, b) =>
            a.seed - b.seed || arms.indexOf(a.arm) - arms.indexOf(b.arm),
        );
      if (own.length) {
        source.options[1].disabled = false;
        source.options[1].text = `自己算的 ${complete.length} 個種子 · ${ticks / DAY} 天`;
        source.value = "own";
        habitat.value = place;
        draw();
      }
      return complete.length;
    };
    stop.onclick = () => {
      const n = keep();
      finish(
        n
          ? `已停止，保留 ${n} 個完整的種子。`
          : "已停止，還沒有完整算完的種子。",
      );
    };
    const threads = Math.max(
      1,
      Math.min(
        4,
        work.length,
        Math.floor((navigator.hardwareConcurrency || 2) / 2),
      ),
    );
    workers = Array.from({ length: threads }, () => {
      const worker = new Worker(
        new URL("./societyWorker.ts", import.meta.url),
        {
          type: "module",
        },
      );
      const feed = () => {
        if (next < work.length) worker.postMessage(work[next++]);
      };
      worker.onerror = () => finish("運算失敗，請重試。");
      worker.onmessage = ({ data }) => {
        if (data.error) return finish(data.error);
        done.push(data.row);
        meter.value = done.length / work.length;
        if (done.length === work.length) {
          keep();
          return finish(
            `完成 ${work.length} 場，每步核帳通過。需時 ${Math.round((performance.now() - began) / 1000)} 秒。`,
          );
        }
        const left =
          ((performance.now() - began) / done.length) *
          (work.length - done.length);
        status.textContent = `已完成 ${done.length} / ${work.length} 場${done.length >= threads * 2 ? `，約剩 ${Math.max(1, Math.round(left / 1000))} 秒` : ""}。`;
        feed();
      };
      feed();
      return worker;
    });
  };
  habitat.onchange = source.onchange = draw;
  fetch(new URL("../docs/experiments/society50.json", import.meta.url))
    .then((r) => {
      if (!r.ok) throw Error();
      return r.json();
    })
    .then((file: { rows: Row[] }) => {
      saved = file.rows;
      if (source.value === "saved") draw();
      if (!workers.length) status.textContent = "";
    })
    .catch(() => {
      if (!workers.length)
        status.textContent = "已算好的結果載入失敗，仍可用自己的種子重算。";
    });
  return () => {
    for (const w of workers) w.terminate();
  };
}
