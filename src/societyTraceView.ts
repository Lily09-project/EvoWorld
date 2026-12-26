import { DAY } from "./engine.ts";
import { labels, type Policy, type Trial } from "./society.ts";
import { causeLabels, speciesLabels } from "./extinction.ts";
import { lineChart } from "./lineChart.ts";
import type { Species } from "./ecology.ts";
import {
  every,
  families,
  firstDifference,
  measures,
  type Census,
  type Life,
  type Measure,
  type Moment,
  type Person,
} from "./societyTrace.ts";

export const sideNames = ["原始行為", "實驗組"];
const day = (tick: number) => (tick / DAY).toFixed(1);
const signed = (n: number, digits: number) =>
  (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(digits);
const ends = { energy: "○", hunted: "✕", age: "●" };
const shown = 8;

function fate(p: Person, whole: boolean) {
  if (p.died === undefined)
    return whole ? "觀察窗結束時仍存活" : "計算停止時仍存活";
  return (
    `第 ${day(p.died)} 天` +
    (p.cause === "hunted" ? `遭 #${p.by} 捕食` : causeLabels[p.cause!])
  );
}
function people(sides: Census[]) {
  const columns = [
    "id",
    "parent",
    "family",
    "generation",
    "species",
    "born",
    "died",
    "cause",
    "by",
    "speed",
    "sight",
    "threshold",
    "turn",
  ] as const;
  return (
    ["run", ...columns].join() +
    "\n" +
    sides
      .flatMap((c, i) =>
        c.people.map((p) =>
          [
            i ? "strategy" : "baseline",
            ...columns.map((k) => p[k] ?? ""),
          ].join(),
        ),
      )
      .join("\n") +
    "\n"
  );
}

// Leads from the difference between two runs to families, animals and events.
export function traceSection(
  root: HTMLElement,
  options: Trial,
  sides: Census[],
  download: (data: string, name: string) => void,
) {
  const lost = (["hunter", "grazer"] as Species[]).find((s) =>
    sides.some((c) =>
      c.people.every((p) => p.species !== s || p.died !== undefined),
    ),
  );
  let species: Species = lost ?? "hunter",
    measure: Measure = "births",
    family = 0,
    everything = false,
    worker: Worker | undefined;
  const whole = (side: number) => sides[side].end === options.ticks;
  // Only the population limit stops a run while animals are still alive.
  const cut = sides.some(
    (c, i) => !whole(i) && c.people.some((p) => p.died === undefined),
  );
  const find = (side: number, id: number) => sides[side].people[id - 1];
  const link = (side: number, id: number) =>
    `<button type="button" class="so-link" data-side="${side}" data-person="${id}">#${id}</button>`;

  root.innerHTML = `<h3>差異從哪裡來</h3>${opening()}
 <div class="so-filters"><label>物種<select id="soSpecies"><option value="hunter">獵手</option><option value="grazer">草食者</option></select></label>
 <label>比較<select id="soMeasure">${Object.entries(measures)
   .map(([k, v]) => `<option value="${k}">${v}</option>`)
   .join("")}</select></label></div>
 <div id="soFamilies"></div><section id="soFamily" aria-label="家族成員"></section><section id="soLife" aria-label="個體的一生"></section>
 <p><button type="button" id="soPeople">下載兩組個體 CSV</button></p>`;
  const pick = <T extends HTMLElement>(id: string) =>
    root.querySelector<T>("#" + id)!;
  const kind = pick<HTMLSelectElement>("soSpecies"),
    metric = pick<HTMLSelectElement>("soMeasure"),
    table = pick("soFamilies"),
    members = pick("soFamily"),
    life = pick("soLife");
  kind.value = species;

  function opening() {
    const first = firstDifference(sides[0], sides[1]);
    if (!first) return "<p>兩組的出生與死亡完全相同。</p>";
    const tell = first.sides
      .map((list, side) =>
        list.length
          ? `只在${sideNames[side]}：${list
              .map((c) =>
                c.kind === "born"
                  ? `#${c.person.id} 出生（親代 ${link(side, c.person.parent)}）`
                  : `${link(side, c.person.id)} ${c.person.cause === "hunted" ? `遭 ${link(side, c.person.by!)} 捕食` : causeLabels[c.person.cause!]}`,
              )
              .join("、")}。`
          : "",
      )
      .join("");
    return `<p>兩組從相同的 ${sides[0].founders} 隻創始者開始。第 ${first.tick} 步（第 ${day(first.tick)} 天）首次出現不同的出生或死亡。${tell}</p><p>從這裡開始兩組各自發展，後面的差別有一部分是連鎖反應與巧合，不能都算成策略的直接效果。${cut ? "有一組達到隻數上限而提早停止，兩組觀察的長度不同，數字不能直接相比。" : ""}</p>`;
  }

  function drawFamilies() {
    const t = families(sides[0], sides[1], species, measure),
      digits = measure === "lived" ? 1 : 0;
    const top = t.rows.filter((r) => r.diff).slice(0, shown),
      rest = t.rows.filter((r) => !top.includes(r));
    const sum = (list: typeof t.rows, key: "before" | "after" | "diff") =>
      list.reduce((s, r) => s + r[key], 0);
    const widest = Math.max(1e-9, ...top.map((r) => Math.abs(r.diff)));
    const cells = (r: { before: number; after: number; diff: number }) =>
      `<td>${r.before.toFixed(digits)}</td><td>${r.after.toFixed(digits)}</td><td>${signed(r.diff, digits)}`;
    if (!t.rows.some((r) => r.id === family))
      family = top[0]?.id ?? t.rows[0].id;
    table.innerHTML = `<p class="so-lead">${speciesLabels[species]}的${measures[measure]}：原始行為 ${t.before.toFixed(digits)}，實驗組 ${t.after.toFixed(digits)}，相差 ${signed(t.diff, digits)}。</p>
 <table class="so-families"><thead><tr><th scope="col">家族</th><th scope="col">原始行為</th><th scope="col">實驗組</th><th scope="col">相差</th></tr></thead><tbody>${top
   .map(
     (r) =>
       `<tr><th scope="row"><button type="button" data-family="${r.id}" aria-pressed="${r.id === family}">#${r.id}</button></th>${cells(r)}<span class="so-diff"><i class="${r.diff < 0 ? "less" : "more"}" style="width:${(50 * Math.abs(r.diff)) / widest}%"></i></span></td></tr>`,
   )
   .join("")}
 ${rest.length ? `<tr><th scope="row">其餘 ${rest.length} 個家族</th>${cells({ before: sum(rest, "before"), after: sum(rest, "after"), diff: sum(rest, "diff") })}</td></tr>` : ""}
 <tr class="so-total"><th scope="row">全部</th>${cells(t)}</td></tr></tbody></table>
 <label class="so-other">查看其他家族<select id="soOther">${t.rows
   .slice()
   .sort((a, b) => a.id - b.id)
   .map(
     (r) =>
       `<option value="${r.id}"${r.id === family ? " selected" : ""}>#${r.id} · 相差 ${signed(r.diff, digits)}</option>`,
   )
   .join("")}</select></label>`;
    pick<HTMLSelectElement>("soOther").onchange = (e) => {
      family = Number((e.target as HTMLSelectElement).value);
      drawFamilies();
      pick("soOther").focus();
    };
    drawMembers();
  }

  function drawMembers() {
    const x = (tick: number) => (100 * tick) / options.ticks;
    const column = (side: number) => {
      const own = sides[side].people.filter((p) => p.family === family);
      const count = (test: (p: Person) => boolean) => own.filter(test).length;
      return `<section><h4>${sideNames[side]} · 共 ${own.length} 隻</h4>
 <p>能量耗盡 ${count((p) => p.cause === "energy")}，遭捕食 ${count((p) => p.cause === "hunted")}，存活 ${count((p) => p.died === undefined)}</p>
 <div class="so-lives">${own
   .map((p) => {
     const end = p.died ?? sides[side].end;
     return `<button type="button" class="so-row" data-side="${side}" data-person="${p.id}" aria-label="#${p.id}，第 ${p.generation} 代，第 ${day(p.born)} 天出生，${fate(p, whole(side))}"><span>#${p.id}</span><span class="so-track"><i style="left:${x(p.born)}%;width:${x(end - p.born)}%"></i><b style="left:${x(end)}%">${p.cause ? ends[p.cause] : "▸"}</b></span></button>`;
   })
   .join("")}</div></section>`;
    };
    members.innerHTML = `<h3>家族 #${family}</h3><p>每一列是一隻，橫條從出生畫到死亡，寬度代表 ${options.ticks / DAY} 天。結尾：○ 能量耗盡、✕ 遭捕食${options.ticks >= 60 * DAY ? "、● 壽終" : ""}、▸ 存活。點選可看牠的一生。</p>
 <div class="so-pair" data-kind="${species}">${column(0)}${column(1)}</div>`;
    mark();
  }

  let open: { side: number; id: number } | undefined;
  function mark() {
    root
      .querySelectorAll<HTMLElement>(".so-row")
      .forEach((b) =>
        b.setAttribute(
          "aria-pressed",
          String(
            Number(b.dataset.side) === open?.side &&
              Number(b.dataset.person) === open?.id,
          ),
        ),
      );
  }
  function show(side: number, id: number) {
    const p = find(side, id);
    open = { side, id };
    if (p.species !== species || p.family !== family) {
      species = p.species;
      kind.value = species;
      family = p.family;
      drawFamilies();
    }
    mark();
    const parent = p.parent ? find(side, p.parent) : undefined,
      children = sides[side].people.filter((c) => c.parent === id),
      kills = (s: number) =>
        sides[s].captures.filter((c) => c[1] === id).length;
    const founder = !p.parent;
    const twin = founder ? find(1 - side, id) : undefined;
    const born = (s: number) =>
      sides[s].people.filter((c) => c.parent === id).length;
    life.innerHTML = `<h3 tabindex="-1">#${id} · ${speciesLabels[p.species]} · 第 ${p.generation} 代 · ${sideNames[side]}</h3>
 <p>${founder ? "創始者" : `第 ${day(p.born)} 天出生，親代 ${link(side, p.parent)}`}，${p.died === undefined ? fate(p, whole(side)) : p.cause === "hunted" ? `第 ${day(p.died)} 天遭 ${link(side, p.by!)} 捕食` : fate(p, whole(side))}，共活 ${day((p.died ?? sides[side].end) - p.born)} 天。${children.length ? `子代：${children.map((c) => link(side, c.id)).join(" ")}` : "沒有子代。"}</p>
 ${
   twin
     ? `<p class="so-twin">同一隻在${sideNames[1 - side]}：${fate(twin, whole(1 - side))}，生 ${born(1 - side)} 隻${p.species === "hunter" ? `，捕獲 ${kills(1 - side)} 隻` : ""}（這裡生 ${born(side)} 隻${p.species === "hunter" ? `，捕獲 ${kills(side)} 隻` : ""}）。<button type="button" data-side="${1 - side}" data-person="${id}">改看${sideNames[1 - side]}</button></p>`
     : `<p>編號大於 ${sides[side].founders} 的個體是開始後才出生的，兩組的同一個編號是不同的生物，不能互相對照。</p>`
 }
 <table><thead><tr><th scope="col">性狀</th><th scope="col">遺傳值</th><th scope="col">與親代差</th></tr></thead><tbody>${(
   [
     ["speed", "速度"],
     ["sight", "感知"],
     ["threshold", "繁殖門檻"],
     ["turn", "轉向"],
   ] as const
 )
   .map(
     ([k, name]) =>
       `<tr><th scope="row">${name}</th><td>${p[k].toFixed(2)}</td><td>${parent ? signed(p[k] - parent[k], 2) : "—"}</td></tr>`,
   )
   .join("")}</tbody></table>
 <div id="soStory" role="status"><p>重播牠的一生…</p></div>`;
    life.querySelector("h3")!.focus({ preventScroll: true });
    life.scrollIntoView({ block: "start" });
    const story = pick("soStory");
    worker?.terminate();
    worker = new Worker(new URL("./societyWorker.ts", import.meta.url), {
      type: "module",
    });
    worker.onerror = () => {
      story.innerHTML = "<p>重播失敗，請再點一次。</p>";
    };
    worker.onmessage = ({ data }) => {
      worker?.terminate();
      if (data.error) {
        story.textContent = data.error;
        return;
      }
      tell(story, side, data.life);
    };
    worker.postMessage({
      ...options,
      enabled: side ? options.enabled : [],
      id,
    });
  }

  const text = (side: number, m: Moment) => {
    const others = m.others.map((id) => link(side, id)).join(" ");
    switch (m.kind) {
      case "born":
        return `出生，親代 ${others}`;
      case "child":
        return `生下 ${others}`;
      case "kill":
        return `捕獲 ${others}`;
      case "fled":
        return `躲避獵手 ${m.count} 步`;
      case "died":
        return others ? `遭 ${others} 捕食` : "死亡";
      case "flock":
      case "share":
      case "defend":
        return `${labels[m.kind]} ${m.count} 次，對象 ${others}`;
      default:
        return `${labels[m.kind]} ${m.count} 步`;
    }
  };
  function tell(box: HTMLElement, side: number, data: Life) {
    const a = data.account;
    const major = data.moments.filter((m) =>
      ["born", "child", "kill", "died"].includes(m.kind),
    );
    const minor = data.moments.length - major.length;
    const rows: [string, number][] = [
      ["起始能量", a.initial],
      ["吃植物", a.food],
      ["捕食", a.hunt],
      ["同伴分享", a.received],
      ["基礎代謝", -a.basal],
      ["移動", -a.move],
      ["感知", -a.vision],
      ["逃跑", -a.escape],
      ...(Object.entries(data.costs) as [Policy, number][]).map(
        ([k, v]): [string, number] => [labels[k] + "附加費", -v],
      ),
      ["分享給同伴", -a.given],
      ["繁殖", -a.birth],
      ["被捕食時失去", -a.loss],
    ];
    box.innerHTML = `<h4>能量變化</h4><div id="soEnergy"></div>
 <h4>重要事件 · ${major.length} 件</h4>
 ${minor ? `<label class="so-all"><input type="checkbox"${everything ? " checked" : ""}>也列出躲避與策略動作（${minor} 段）</label>` : ""}
 <ol class="so-moments"></ol>
 <details><summary>能量收支 · ${Math.abs(data.error) < 1e-6 ? "核對相符" : "收支不符"}</summary><table><tbody>${rows
   .filter(([, v]) => v)
   .map(
     ([k, v]) => `<tr><th scope="row">${k}</th><td>${signed(v, 1)}</td></tr>`,
   )
   .join(
     "",
   )}<tr><th scope="row">${data.cause ? "死亡時剩餘" : "目前能量"}</th><td>${a.final.toFixed(1)}</td></tr></tbody></table></details>`;
    lineChart(box.querySelector("#soEnergy")!, {
      label: "能量",
      days: options.ticks / DAY,
      per: DAY / every,
      max: 120,
      ticks: [0, 60, 120],
      show: (v) => v.toFixed(0),
      missing: "不在場",
      series: [
        {
          name: "能量",
          color: species === "hunter" ? "--so-hunter" : "--so-grazer",
          values: data.energy,
        },
      ],
    });
    const list = box.querySelector("ol")!;
    const fill = () => {
      list.innerHTML = (everything ? data.moments : major)
        .map((m) => {
          const said =
            m.kind === "died" && !m.others.length
              ? causeLabels[data.cause!]
              : text(side, m);
          return `<li><time>第 ${day(m.tick)}${m.until - m.tick >= DAY / 10 ? "–" + day(m.until) : ""} 天</time><span>${said}</span></li>`;
        })
        .join("");
    };
    fill();
    const toggle = box.querySelector<HTMLInputElement>(".so-all input");
    if (toggle)
      toggle.onchange = () => {
        everything = toggle.checked;
        fill();
      };
  }

  root.onclick = (e) => {
    const b = (e.target as HTMLElement).closest("button");
    if (!b) return;
    if (b.dataset.person)
      show(Number(b.dataset.side), Number(b.dataset.person));
    if (b.dataset.family) {
      family = Number(b.dataset.family);
      drawFamilies();
      root.querySelector<HTMLElement>(`[data-family="${family}"]`)?.focus();
    }
    if (b.id === "soPeople")
      download(people(sides), `society-${options.seed}-individuals.csv`);
  };
  kind.onchange = () => {
    species = kind.value as Species;
    drawFamilies();
  };
  metric.onchange = () => {
    measure = metric.value as Measure;
    drawFamilies();
  };
  drawFamilies();
  return { show, dispose: () => worker?.terminate() };
}
