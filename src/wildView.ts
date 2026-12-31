import { advanceWild, wild, paint, hazard, rank, type Entry } from "./wild.ts";
import { clamp, DAY } from "./engine.ts";
import "./wild.css";
import { library, report } from "./fieldbook.ts";
import { infect, night, nocturnal } from "./rhythm.ts";
export function mountWild(root: HTMLElement) {
  root.innerHTML = `<section class="wild"><h2>野境遠征</h2>
 <p>獨立沙盒 · 離開前請手動儲存。極限模式每十天遭災，降雨逐步減至兩成，不能改造。洪水與熱浪持續三天。</p>
 <div><button id="playWild">播放</button><button id="dayWild">前進一天</button><button id="hardWild">開始極限</button><button id="resetWild">新沙盒</button></div>
 <strong id="wildStats"></strong>
 <div><button id="immerse">全螢幕觀察</button><button id="illness">感染甲</button><label>交替災害<select id="wildPeriod"><option value="0">手動</option><option value="5">每五天</option><option value="10">每十天</option><option value="20">每二十天</option></select></label><label>強度<select id="severity"><option value="1">弱</option><option value="2" selected>中</option><option value="3">強</option></select></label></div>
 <div class="wildScene"><canvas width="960" height="600" id="vista" aria-label="遠征島嶼，點選生物或改造地形"></canvas><canvas id="overview" width="160" height="100" aria-label="族群與視野小地圖"></canvas></div>
 <div><label>工具 <select id="brush"><option value="0">觀察生物</option><option value="1">草地</option><option value="2">森林</option><option value="5">水域</option></select></label><label><input type="checkbox" checked id="herd">群聚</label><button id="flood">洪水</button><button id="hot">熱浪</button><button id="wide">全島</button></div>
 <small>點地圖跟隨最近個體，或用工具改造陸地。洪水淹沒河岸，熱浪抑制食物生長。小地圖可定位。</small><p id="wildMsg" role="status"></p>
 <small>米白為日行種，青色為夜行種，金色為追蹤標記。感染後移動減慢，紅圈表示染病，兩天後存活者免疫。不同家族在同區域競爭會消耗能量。</small>
 <h3>族群消長</h3><canvas id="populationLines" width="600" height="180" role="img"></canvas><p id="chronicle"></p>
 <details id="wildFiles"><summary>本機存檔與續玩</summary><p id="fileMsg" role="status"></p><div id="slots"></div></details>
 <h3>基因對照</h3><div><label>甲 <select id="geneA"></select></label><label>乙 <select id="geneB"></select></label><button id="trackWild">追蹤甲</button></div><p id="genes"></p>
 <small>身長反映速度，眼睛大小反映視野。</small>
 <h3>演化時間軸</h3><div id="wildLog"></div>
 <h3>本機生存榜</h3><p>按存活天數、期末族群排名，僅保留前十名。每輪結束或離開時記錄。</p><ol id="wildRanks"></ol></section>`;
  const scene = root.querySelector(".wild")!;
  const el = <T extends HTMLElement = HTMLElement>(id: string) =>
    scene.querySelector<T>("#" + id)!;
  const canvas = el<HTMLCanvasElement>("vista"),
    mini = el<HTMLCanvasElement>("overview"),
    c = canvas.getContext("2d")!,
    m = mini.getContext("2d")!,
    bg = document.createElement("canvas");
  bg.width = 960;
  bg.height = 600;
  const b = bg.getContext("2d")!,
    sel = (id: string) => el<HTMLSelectElement>(id);
  const key = "EvoWorld.wild.1";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  b.scale(6, 6);
  let rows: Entry[] = [];
  try {
    const data = JSON.parse(localStorage.getItem(key) || "[]");
    if (Array.isArray(data))
      rows = data
        .filter((r) => r && [r.seed, r.days, r.count].every(Number.isFinite))
        .slice(0, 10);
  } catch {}
  const ranks = () =>
    el("wildRanks").replaceChildren(
      ...rows.map((r) => {
        const li = document.createElement("li");
        li.textContent =
          (r.hard ? "極限" : "沙盒") +
          " · " +
          r.days +
          " 天 · " +
          r.count +
          " 隻 · 種子 " +
          r.seed;
        return li;
      }),
    );
  let s = wild(2048),
    w = s.world,
    run = false,
    frame = 0,
    last = 0,
    stamp = "",
    focus = 0,
    x = 80,
    y = 50,
    z = 1,
    tx = x,
    ty = y,
    tz = z,
    logged = false;
  const save = () => {
    if (logged || !w.tick) return;
    logged = true;
    rows = rank(rows, {
      days: w.tick / DAY,
      count: w.animals.length,
      seed: w.config.seed,
      hard: s.hard,
    });
    try {
      localStorage.setItem(key, JSON.stringify(rows));
    } catch {
      el("wildMsg").textContent = "無法儲存排行榜";
    }
    if (scene.isConnected) ranks();
  };
  function refresh() {
    report(s, scene);
    sel("wildPeriod").value = String(s.period);
    sel("severity").value = String(s.strength);
    sel("wildPeriod").disabled = sel("severity").disabled = s.hard || !!s.hazard;
    const done = !w.animals.length || w.animals.length >= 2000;
    if (done) {
      run = false;
      save();
    }
    for (const id of ["playWild", "dayWild"])
      el<HTMLButtonElement>(id).disabled = done;
    el("playWild").textContent = run ? "暫停" : "播放";
    el("wildStats").textContent =
      (s.hard ? "極限" : "沙盒") +
      " · " +
      w.env!.season +
      "季 " +
      (w.tick / DAY).toFixed(1) +
      " 天 · " +
      w.animals.length +
      " 隻 · " +
      (done ? "已結束" : s.hazard || "平穩") +
      " · " +
      (night(w.tick) ? "夜間" : "白天") +
      " · 感染 " +
      s.life.sick.size +
      " · 免疫 " +
      s.life.immune.size;
    for (const id of ["brush", "flood", "hot"])
      el<HTMLButtonElement>(id).disabled = done || s.hard || !!s.hazard;
    const pop = w.animals;
    for (const [i, id] of ["geneA", "geneB"].entries()) {
      const node = sel(id),
        old = +node.value;
      if (
        node.options.length !== pop.length ||
        pop.some((a, j) => +node.options[j]?.value !== a.id)
      ) {
        node.replaceChildren(
          ...pop.map((a) => new Option("#" + a.id, String(a.id))),
        );
        node.value = String(
          pop.find((a) => a.id === old)?.id ?? pop[i]?.id ?? pop[0]?.id,
        );
      }
    }
    el("genes").textContent = ["geneA", "geneB"]
      .map((id) => pop.find((a) => a.id === +sel(id).value))
      .map((a) =>
        a
          ? "#" +
            a.id +
            (nocturnal(a) ? " 夜行" : " 日行") +
            (s.life.sick.has(a.id)
              ? " · 感染"
              : s.life.immune.has(a.id)
                ? " · 免疫"
                : "") +
            " 速度 " +
            a.speed.toFixed(1) +
            " · 視野 " +
            a.sight.toFixed(1) +
            " · 繁殖門檻 " +
            a.threshold.toFixed(1)
          : "—",
      )
      .join("\n");
    if (
      el("wildLog").firstChild &&
      el("wildLog").dataset.latest ===
        String(s.events[0]?.day) + s.events.length
    )
      return;
    el("wildLog").dataset.latest = String(s.events[0]?.day) + s.events.length;
    el("wildLog").replaceChildren(
      ...s.events.map((e) => {
        const btn = document.createElement("button");
        btn.textContent =
          e.day.toFixed(1) + " 天 · " + e.text + " · " + e.count + " 隻";
        btn.onclick = () => {
          focus = 0;
          tx = e.x;
          ty = e.y;
          tz = 2;
        };
        return btn;
      }),
    );
  }
  function draw() {
    const season = "春夏秋冬".indexOf(w.env!.season),
      tag = s.revision + "-" + season;
    if (stamp !== tag) {
      stamp = tag;
      const palette = [
        "#143c50",
        ["#abd490", "#d8d889", "#dbaf6c", "#dfe8df"][season],
        ["#36845b", "#257056", "#ae5733", "#90aaa5"][season],
        "#d2ae83",
        "#4195ad",
        "#449fbc",
        "#737474",
        "#a08c6a",
        "#ecdcba",
      ];
      w.studioCover!.forEach((k, i) => {
        b.fillStyle = palette[k];
        b.fillRect(i % 160, Math.floor(i / 160), 1, 1);
      });
      // Paint terrain details only after an edit, a flood or a season change.
      w.studioCover!.forEach((k, i) => {
        const u = i % 160,
          v = Math.floor(i / 160);
        const noise = Math.abs(Math.sin(i * 31.19) * 9187) % 1;
        if (k === 2 && noise < 0.13) {
          b.fillStyle = "#13292655";
          b.beginPath();
          b.ellipse(u + 0.45, v + 0.7, 1.05, 0.7, 0, 0, Math.PI * 2);
          b.fill();
          b.fillStyle = ["#79bc60", "#439567", "#e99138", "#edf6ff"][season];
          b.beginPath();
          b.moveTo(u, v - 1.45);
          b.lineTo(u - 1, v + 0.65);
          b.lineTo(u + 1, v + 0.65);
          b.fill();
          b.fillStyle = "#133c3b44";
          b.beginPath();
          b.moveTo(u, v - 1.45);
          b.lineTo(u, v + 0.65);
          b.lineTo(u + 1, v + 0.65);
          b.fill();
        } else if (!k || k === 4 || k === 5) {
          if (
            !k &&
            [i - 1, i + 1, i - 160, i + 160].some((j) => w.studioCover![j])
          ) {
            b.fillStyle = "#70c1bd";
            b.fillRect(u, v, 1, 1);
          } else if (noise < 0.035) {
            b.fillStyle = "#b9eafa55";
            b.fillRect(u, v, 1.5, 0.18);
          }
        } else if (k === 1 && noise < 0.15) {
          b.fillStyle = season === 0 ? "#fff5bd" : "#24483a44";
          b.fillRect(u, v, 0.32, 0.48);
        }
      });
    }
    const a = w.animals.find((v) => v.id === focus);
    if (a) {
      tx = a.x;
      ty = a.y;
    }
    const t = reduced.matches ? 1 : 0.2;
    z += (tz - z) * t;
    x = clamp(x + (tx - x) * t, 80 / z, 160 - 80 / z);
    y = clamp(y + (ty - y) * t, 50 / z, 100 - 50 / z);
    c.setTransform(6 * z, 0, 0, 6 * z, 480 - x * 6 * z, 300 - y * 6 * z);
    c.drawImage(bg, 0, 0, 160, 100);
    if (night(w.tick)) {
      c.fillStyle = "#0e134566";
      c.fillRect(0, 0, 160, 100);
    }
    const time = reduced ? 0 : w.tick;
    for (let i = 0; i < 5; i++) {
      const u = ((i * 42 + time / 30) % 210) - 25,
        v = 10 + ((i * 29) % 78);
      for (const j of [-1, 0, 1]) {
        c.fillStyle = "#10233822";
        c.beginPath();
        c.ellipse(u + j * 5 + 2, v + 4, 7, 3.2, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "#ffffff40";
        c.beginPath();
        c.ellipse(u + j * 5, v, 7, j ? 3 : 4.5, 0, 0, Math.PI * 2);
        c.fill();
      }
    }
    c.fillStyle = "#d3fbff88";
    for (let i = 0; i < 210; i++) {
      const p = (i * 763) % 16000;
      if ([4, 5].includes(w.studioCover![p]))
        c.fillRect(
          p % 160,
          Math.floor(p / 160),
          0.9 + 0.5 * Math.sin(time / 22 + i),
          0.18,
        );
    }
    m.drawImage(bg, 0, 0, 160, 100);
    c.fillStyle = "#fff4b2";
    for (const i of w.food)
      c.fillRect(i % 160, Math.floor(i / 160), 0.65, 0.65);
    m.fillStyle = "#112735";
    for (const v of w.animals) {
      m.fillRect(v.x, v.y, 2, 2);
      if (Math.abs(v.x - x) > 80 / z + 3 || Math.abs(v.y - y) > 50 / z + 3)
        continue;
      c.save();
      c.translate(v.x, v.y);
      c.rotate(v.angle);
      if (s.life.sick.has(v.id)) {
        c.strokeStyle = "#a51435";
        c.lineWidth = 0.32;
        c.beginPath();
        c.arc(0, 0, 1.85, 0, Math.PI * 2);
        c.stroke();
      }
      const stride = reduced ? 0 : Math.sin(time * 0.3 + v.id) * 0.4;
      c.fillStyle = "#283d4d";
      c.fillRect(-0.4 + stride, -1, 0.4, 0.5);
      c.fillRect(-0.4 - stride, 0.5, 0.4, 0.5);
      if (!reduced && w.tick - (s.life.ate.get(v.id) ?? -100) < 25) {
        c.fillStyle = "#ffdb3b";
        c.beginPath();
        c.arc(1.45, 0, 0.3 + 0.2 * Math.sin(time), 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle =
        v.id === focus ? "#ffe976" : nocturnal(v) ? "#64edff" : "#fff9e6";
      c.strokeStyle = "#27334b";
      c.lineWidth = 0.24;
      c.beginPath();
      c.ellipse(0, 0, 0.75 + v.speed / 18, 0.74, 0, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = "#223247";
      c.beginPath();
      c.arc(0.45, -0.12, 0.12 + v.sight / 60, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
    m.strokeStyle = "white";
    m.strokeRect(x - 80 / z, y - 50 / z, 160 / z, 100 / z);
    if (s.hazard === "熱浪") {
      c.fillStyle = "#ff661935";
      c.fillRect(0, 0, 160, 100);
    }
  }
  function loop(now: number) {
    if (!scene.isConnected) return;
    if (now - last >= 33) {
      last = now;
      if (run) {
        advanceWild(s, 5);
        if (w.tick % 50 === 0 || !w.animals.length || w.animals.length >= 2000)
          refresh();
      }
      if (
        run ||
        Math.abs(z - tz) > 0.001 ||
        Math.abs(clamp(tx, 80 / z, 160 - 80 / z) - x) > 0.01 ||
        Math.abs(clamp(ty, 50 / z, 100 - 50 / z) - y) > 0.01
      )
        draw();
    }
    frame = requestAnimationFrame(loop);
  }
  const track = () => {
    focus = +sel("geneA").value;
    tz = 3;
    draw();
  };
  sel("geneA").onchange = sel("geneB").onchange = refresh;
  el("trackWild").onclick = track;
  el("wide").onclick = () => {
    focus = 0;
    tx = 80;
    ty = 50;
    tz = 1;
  };
  mini.onclick = (e) => {
    focus = 0;
    tx = (e.offsetX / mini.clientWidth) * 160;
    ty = (e.offsetY / mini.clientHeight) * 100;
    tz = 2;
  };
  canvas.onclick = (e) => {
    const u = x + ((e.offsetX / canvas.clientWidth - 0.5) * 160) / z,
      v = y + ((e.offsetY / canvas.clientHeight - 0.5) * 100) / z;
    const brush = +sel("brush").value;
    if (brush && !sel("brush").disabled) {
      el("wildMsg").textContent = paint(
        s,
        Math.floor(u),
        Math.floor(v),
        brush as 1 | 2 | 5,
      )
        ? "已改造地形"
        : "請選擇其他陸地";
      draw();
    } else if (w.animals.length) {
      const dist = (a: (typeof w.animals)[number]) =>
        (a.x - u) ** 2 + (a.y - v) ** 2;
      sel("geneA").value = String(
        w.animals.reduce((a, b) => (dist(a) < dist(b) ? a : b)).id,
      );
      track();
    }
    refresh();
  };
  el("playWild").onclick = () => {
    run = !run;
    refresh();
  };
  el("dayWild").onclick = () => {
    run = false;
    advanceWild(s, DAY);
    draw();
    refresh();
  };
  el<HTMLInputElement>("herd").onchange = () =>
    (s.herd = el<HTMLInputElement>("herd").checked);
  for (const id of ["flood", "hot"])
    el(id).onclick = () => {
      hazard(s, id === "hot" ? "熱浪" : "洪水");
      el("wide").click();
      draw();
      refresh();
    };
  for (const id of ["hardWild", "resetWild"])
    el(id).onclick = () => {
      save();
      s = wild(
        crypto.getRandomValues(new Uint32Array(1))[0] >>> 1,
        id === "hardWild",
      );
      w = s.world;
      logged = run = false;
      stamp = "";
      sel("brush").value = "0";
      el<HTMLInputElement>("herd").checked = true;
      el("wide").click();
      refresh();
      draw();
    };
  sel("wildPeriod").onchange = () => (s.period = +sel("wildPeriod").value);
  sel("severity").onchange = () => (s.strength = +sel("severity").value);
  el("illness").onclick = () => {
    const a = w.animals.find((a) => a.id === +sel("geneA").value);
    if (a) {
      infect(s.life, a, w.tick);
      refresh();
      draw();
    }
  };
  const stage = el("vista").parentElement!;
  const exit = document.createElement("button");
  exit.textContent = "退出全螢幕";
  exit.id = "leaveWild";
  stage.append(exit);
  exit.onclick = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    stage.classList.remove("expanded");
  };
  el("immerse").onclick = async () => {
    try {
      await stage.requestFullscreen();
    } catch {
      stage.classList.add("expanded");
    }
  };
  library(
    scene,
    () => s,
    (next) => {
      s = next;
      w = s.world;
      logged = run = false;
      stamp = "";
      el<HTMLInputElement>("herd").checked = s.herd;
      sel("brush").value = "0";
      el("wildLog").replaceChildren();
      el("wide").click();
      x = 80;
      y = 50;
      z = 1;
      draw();
      refresh();
    },
    canvas,
  );
  ranks();
  refresh();
  draw();
  frame = requestAnimationFrame(loop);
  return () => {
    cancelAnimationFrame(frame);
    save();
  };
}
