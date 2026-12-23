import { regional } from "./migration.ts";
import type { Frame, Log } from "./session.ts";
import type { Archive } from "./archive.ts";
import { tones } from "./habitat.ts";
import "./seasons.css";
const $ = (id: string) => document.getElementById(id)!;
const bank = (n: number) => (n ? "東" : "西");
const island = (n: number) => (n ? "B" : "A");
const species = (s: string) => (s === "hunter" ? "獵手" : "草食者");
const fmt = (v: number | null) => (v === null ? "—" : v.toFixed(3));
const pct = (a: number, b: number) =>
  b ? ((100 * a) / b).toFixed(1) + "%" : "—";
export function updateWeather(
  w: Frame,
  side: number,
  pair: boolean,
  mode: string,
) {
  const e = w.env!;
  const dry = Math.max(0, e.droughtUntil - w.tick);
  $("weather").textContent =
    island(side) +
    " 島 · " +
    e.season +
    "季  " +
    e.temperature.toFixed(1) +
    " °C　雨量 ×" +
    e.rain.toFixed(2) +
    (dry ? " · 乾旱剩 " + Math.ceil(dry / 200) + " 日" : "");
  $("splitBridge").hidden = pair || w.done;
  $("bridge").textContent = e.corridor ? "關閉陸橋" : "開放陸橋";
  $("dry").textContent = dry ? "結束乾旱" : "乾旱 10 天";
  $("burn").title = "以目前生物為中心，燒除半徑 12 格內植物";
  for (const id of ["dry", "bridge", "burn"])
    ($(id) as HTMLButtonElement).disabled = w.done;
  const legend =
    mode === "terrain"
      ? ["海", "草原", "森林", "沙漠", "河流", "湖泊", "山脈", "山口", "陸橋"]
          .map((n, i) => '<b style="--swatch:' + tones[i] + '">' + n + "</b>")
          .join("")
      : mode === "food"
        ? "亮色格為可攝食植物"
        : mode === "paths"
          ? "淡綠色可通行 · 深色點紋為阻隔"
          : "最近定居方向 · " +
            (e.last
              ? "#" +
                e.last.id +
                " " +
                bank(e.last.from) +
                " → " +
                bank(e.last.to)
              : "尚無紀錄");
  const key =
    legend +
    "　｜　跨區 " +
    e.crossings +
    " · 定居 " +
    e.total +
    " · 撤離 " +
    e.exits;
  if ($("mapKey").dataset.key !== key) {
    $("mapKey").innerHTML = key;
    $("mapKey").dataset.key = key;
  }
}
const save = (name: string, data: Blob) => {
  const link = document.createElement("a");
  link.download = name;
  link.href = URL.createObjectURL(data);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
};
type Filters = { at: number; range: number; to: number; source: number };
export function openEnvironment(
  host: HTMLElement,
  log: Log,
  worlds: Frame[],
  archives: Archive[],
  visit: (i: number, id: number) => void,
) {
  const all = worlds.map((w, i) => w.animals.concat(archives[i].since()));
  const first = Math.max(...worlds.map((w) => w.history[0].day * 200));
  let f: Filters = { at: log.tick, range: 100, to: -1, source: -1 };
  const panel = document.createElement("section");
  panel.className = "habitats";
  host.replaceChildren(panel);
  panel.innerHTML = `<h2>遷徙與棲地</h2>種子 ${log.config.seed} · 引擎 ${log.engine} · ${log.fork === null ? "單島" : "第 " + log.fork + " 步分岔"} · 每季 25 日
 <div class="envTools"><label>期間 <select id="ecoWindow"><option>7</option><option>30</option><option selected>100</option><option>400</option></select> 日</label>
 <label>定居方向 <select id="destination"><option value="-1">雙向</option><option value="1">西 → 東</option><option value="0">東 → 西</option></select></label>
 <label>島嶼 <select id="source"><option value="-1">全部</option>${worlds.map((_, i) => '<option value="' + i + '">' + island(i) + "</option>").join("")}</select></label>
 <button id="ecoCSV">明細 CSV</button><button id="ecoPNG">趨勢 PNG</button><button id="ecoJSON">重播 JSON</button></div>
 <canvas width="1600" height="450" aria-label="有效降雨、溫度與定居趨勢，詳見逐日表"></canvas>
 <div class="envTools"><input style="flex:1;min-width:120px" id="ecoCursor" aria-label="觀察步" type="range" min="${first}" max="${log.tick}" value="${log.tick}"><output id="ecoRange"></output></div>
 <div id="regional"></div>`;
  const canvas = panel.querySelector("canvas")!,
    g = canvas.getContext("2d")!;
  $("ecoJSON").onclick = () =>
    save(
      "season.json",
      new Blob([JSON.stringify(log)], { type: "application/json" }),
    );
  $("ecoPNG").onclick = () =>
    canvas.toBlob((b) => {
      if (b) save("climate.png", b);
    });
  function render() {
    const start = Math.max(first, f.at - f.range * 200);
    $("ecoRange").textContent =
      start + " ～ " + f.at + " 步 · " + (f.at / 200).toFixed(2) + " 日";
    const csv: string[] = [];
    const direction = f.to < 0 ? "雙向" : f.to ? "西到東" : "東到西";
    const record = (i: number, ...row: unknown[]) =>
      csv.push(
        [
          log.engine,
          log.config.seed,
          island(i),
          log.fork,
          start,
          f.at,
          direction,
          ...row,
          ...Array(Math.max(0, 13 - row.length)).fill(""),
        ].join(","),
      );
    g.fillStyle = "#f4f8ed";
    g.fillRect(0, 0, 1600, 450);
    g.fillStyle = "#153f36";
    g.font = "bold 27px sans-serif";
    g.fillText(
      "種子 " +
        log.config.seed +
        "   /   " +
        start +
        " – " +
        f.at +
        " 步   /   " +
        direction +
        "   ·   A 實線   B 虛線   × 野火   ▼ 乾旱干預",
      40,
      42,
    );
    const x = (t: number) =>
      100 + (1420 * (t - start)) / Math.max(1, f.at - start);
    const flows: string[] = [],
      days: string[] = [],
      events: string[] = [],
      groups: string[] = [];
    const rows = worlds.map((w, i) => {
      const ev = w.env!.migrations.filter(
        (m) =>
          m.reason !== "撤離" &&
          m.tick > start &&
          m.tick <= f.at &&
          (f.to < 0 || m.to === f.to),
      );
      return w.history
        .filter((r) => r.day * 200 >= start && r.day * 200 <= f.at)
        .map((r) => ({
          ...r,
          n: ev.filter((m) => Math.ceil(m.tick / 200) === r.day).length,
        }));
    });
    const max = Math.max(1, ...rows.flat().map((r) => r.n));
    g.font = "22px sans-serif";
    const labels = ["溫度 °C", "雨量倍率", "每日定居"];
    for (let j = 0; j < 3; j++) {
      g.fillStyle = "#41605b";
      g.fillText(labels[j] + "   0–" + [40, 1.5, max][j], 32, 77 + 114 * j);
      g.fillStyle = "#d3ded5";
      g.fillRect(100, 161 + 114 * j, 1420, 2);
    }
    for (let k = 0; k <= 4; k++) {
      g.fillStyle = "#35554a";
      g.fillText(
        "日 " + ((start + ((f.at - start) * k) / 4) / 200).toFixed(1),
        70 + 355 * k,
        427,
      );
    }
    const cards = worlds
      .map((w, i) => {
        if (f.source !== -1 && i !== f.source) return "";
        const e = w.env!,
          end = Math.min(w.tick, f.at),
          tag = island(i);
        const history = e.migrations,
          summary = regional(all[i], history, end, start);
        const moves = history.filter(
          (m) =>
            m.tick > start &&
            m.tick <= end &&
            m.reason !== "撤離" &&
            (f.to < 0 || m.to === f.to),
        );
        const byId = new Map(all[i].map((a) => [a.id, a]));
        const tracked = moves.filter((m) => m.tick + 1000 <= end);
        const survived = tracked.filter(
          (m) => (byId.get(m.id)?.died ?? Infinity) > m.tick + 1000,
        ).length;
        record(
          i,
          "定居/個體/五日存活/可追蹤/待觀察/實際末步",
          moves.length,
          new Set(moves.map((m) => m.id)).size,
          survived,
          tracked.length,
          moves.length - tracked.length,
          end,
        );
        for (const m of moves) {
          const row = [
            m.id,
            m.family,
            m.entered,
            m.tick,
            bank(m.from),
            bank(m.to),
            m.reason,
          ];
          record(i, "遷徙", ...row);
          flows.push(
            "<tr><td>" +
              tag +
              '</td><td><button data-kin="' +
              i +
              "-" +
              m.id +
              '">#' +
              m.id +
              "</button></td>" +
              row
                .slice(1)
                .map((v) => "<td>" + v + "</td>")
                .join("") +
              "</tr>",
          );
        }
        for (const a of summary.groups) {
          if (f.to !== -1 && a.settled !== f.to) continue;
          record(
            i,
            "世代",
            a.species,
            a.home,
            a.settled,
            a.generation,
            a.born,
            a.alive,
            a.eligible,
            a.parents,
            a.speed,
            a.sight,
            a.turn,
            a.threshold,
          );
          groups.push(
            [
              tag,
              species(a.species),
              bank(a.home),
              bank(a.settled),
              a.generation,
              a.born,
              a.alive,
              a.parents + "/" + a.eligible,
              pct(a.parents, a.eligible),
              fmt(a.speed),
              fmt(a.sight),
              fmt(a.turn),
              fmt(a.threshold),
            ].join("|"),
          );
        }
        for (const r of rows[i]) {
          record(i, "日報", r.day, r.temperature, r.rain, r.west, r.east, r.n);
          days.push(
            [
              tag,
              r.day,
              r.temperature?.toFixed(1),
              r.rain?.toFixed(2),
              r.west,
              r.east,
              r.n,
            ].join("|"),
          );
        }
        g.setLineDash(i ? [12, 7] : []);
        g.lineWidth = 4;
        g.strokeStyle = i ? "#b85520" : "#056e66";
        g.fillStyle = g.strokeStyle;
        for (let j = 0; j < 3; j++) {
          g.beginPath();
          for (const r of rows[i]) {
            const v = [r.temperature!, r.rain!, r.n][j];
            g.lineTo(
              x(r.day * 200),
              161 + 114 * j - (78 * v) / [40, 1.5, max][j],
            );
          }
          g.stroke();
        }
        g.setLineDash([]);
        for (const tick of e.droughts.filter((t) => t >= start && t <= end)) {
          g.fillText("▼", x(tick), 188);
          if (
            !log.commands.some(
              (c) =>
                c.side === i &&
                c.kind === "drought" &&
                c.tick === tick &&
                c.value,
            )
          ) {
            events.push([tag, tick, "乾旱開始", "10 日", "—"].join("|"));
            record(i, "乾旱開始", tick);
          }
        }
        for (const fire of e.fires.filter(
          (a) => a.tick >= start && a.tick <= end,
        )) {
          events.push(
            [
              tag,
              fire.tick,
              "野火",
              Math.round(fire.x) + " / " + Math.round(fire.y),
              fire.lost + " 株 / " + fire.lost * 18 + " 能量",
            ].join("|"),
          );
          g.fillText("×", x(fire.tick), 298);
          record(
            i,
            "野火",
            fire.tick,
            fire.x,
            fire.y,
            fire.lost,
            fire.lost * 18,
          );
        }
        const forkIndex = log.commands.findIndex((c) => c.side === 1);
        for (const cmd of log.commands.filter(
          (c, n) =>
            (c.side === i || (i === 1 && n < forkIndex)) &&
            c.tick >= start &&
            c.tick <= end &&
            ["drought", "corridor", "rain"].includes(c.kind),
        )) {
          events.push(
            [
              tag,
              cmd.tick,
              cmd.kind === "drought"
                ? "乾旱"
                : cmd.kind === "corridor"
                  ? "陸橋"
                  : "雨量",
              cmd.value,
              "—",
            ].join("|"),
          );

          record(i, cmd.kind, cmd.tick, cmd.value);
        }
        return `<article><h3>${tag} 島 · ${w.done && end === w.tick ? "止於 " + end + " 步" : "觀察至 " + end + " 步"}</h3>
 <strong>${moves.length} 次</strong> 定居 · ${new Set(moves.map((m) => m.id)).size} 隻
 <p>五日存活 ${pct(survived, tracked.length)}（${survived} / ${tracked.length}） · 追蹤中 ${moves.length - tracked.length}</p>
 ${summary.distances
   .map((d) => {
     record(i, "全島性狀距離", d.species, d.west, d.east, d.distance);
     return (
       species(d.species) +
       " · 西 " +
       d.west +
       " / 東 " +
       d.east +
       " · 性狀距離 " +
       fmt(d.distance)
     );
   })
   .join("<br>")}</article>`;
      })
      .join("");
    const table = (name: string, cols: string, items: string[], raw = false) =>
      "<details " +
      (raw ? "open" : "") +
      "><summary>" +
      name +
      " · " +
      items.length +
      '</summary><div class="envScroll"><table><thead><tr>' +
      cols
        .split("|")
        .map((c) => "<th>" + c + "</th>")
        .join("") +
      "</tr></thead><tbody>" +
      items
        .map((row) =>
          raw
            ? row
            : "<tr>" +
              row
                .split("|")
                .map((v) => "<td>" + v + "</td>")
                .join("") +
              "</tr>",
        )
        .join("") +
      "</tbody></table></div></details>";
    $("regional").innerHTML =
      '<div class="envPair">' +
      cards +
      "</div><p>連續停留 200 步計一次定居。五日存活以追蹤滿 1,000 步者為分母。性狀距離比較兩岸同物種，缺樣本顯示 —。日報按完整日，季節溫度為模擬設定。</p>" +
      table(
        "遷徙名單 · 點選個體追溯家族",
        "島|個體|家族|進入步|定居步|從|到|原因",
        flows,
        true,
      ) +
      table("災害與干預", "島|步|事件|中心或設定|損失株數", events) +
      table(
        "世代與棲地 · 依定居岸篩選",
        "島|物種|出生|定居|世代|總數|存活|親代/成熟|繁殖率|速度|感知|轉向|門檻",
        groups,
      ) +
      table("逐日氣候與族群", "島|日|°C|雨量倍數|西岸|東岸|定居", days);
    $("ecoCSV").onclick = () =>
      save(
        "regional.csv",
        new Blob(
          [
            "\ufeff引擎,種子,島,分岔,開始步,截止步,方向,類型,數值1,數值2,數值3,數值4,數值5,數值6,數值7,數值8,數值9,數值10,數值11,數值12\r\n" +
              csv.join("\r\n"),
          ],
          { type: "text/csv" },
        ),
      );
  }
  panel.oninput = () => {
    const num = (id: string) => Number(($(id) as HTMLInputElement).value);
    f = {
      at: num("ecoCursor"),
      range: num("ecoWindow"),
      source: num("source"),
      to: num("destination"),
    };
    render();
  };
  panel.onclick = (e) => {
    const id = (e.target as HTMLElement).dataset.kin;
    if (id) {
      const [i, n] = id.split("-").map(Number);
      visit(i, n);
    }
  };
  render();
}
