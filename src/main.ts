import { card, legends, compareRun, plot } from "./records.ts";
import { showBrain } from "./brain.ts";
import { openEnvironment, updateWeather } from "./seasons.ts";
import { Archive } from "./archive.ts";
import { lineage } from "./lineage.ts";
import { openInsights } from "./insights.ts";
import { frameScheduler } from "./scheduler.ts";
import { chart, exportCard } from "./charts.ts";
import { chance, forkRain, summaryHtml } from "./analysis.ts";
import "./style.css";
import "./grove.css";
import "./theme";
import "./view";
import {
  autoSaves,
  keepAuto,
  newRun,
  saveSlot,
  separate,
  showSlots,
  worthKeeping,
  type AutoSave,
} from "./storage.ts";
import {
  createIcons,
  createElement,
  Sprout,
  Maximize,
  PanelRight,
  SlidersHorizontal,
  FlaskConical,
  History,
  Download,
  Upload,
  CircleHelp,
  Plus,
  GitFork,
  Minus,
  Scan,
  MousePointer2,
  Apple,
  Eraser,
  Sun,
  StepForward,
  RotateCcw,
  Pause,
  Play,
} from "lucide";
import { clamp, cost, CROWD, DAY, defaults } from "./engine.ts";
import type { Animal, Config } from "./engine.ts";
import type { Frame, Log } from "./session.ts";
import { unpack, type Packed } from "./packed.ts";
import { creature, draw, onScenery, unit } from "./art.ts";
import { ending } from "./ending.ts";
import { pinch, whole, type Grip, type Point } from "./gestures.ts";
import { density, type HeatMode } from "./heatmap.ts";
import { showTimeline } from "./timeline.ts";
import {
  todaySeed,
  surprise,
  type Goal,
  challenges,
  levels,
  grade,
  bestScore,
  type Challenge,
  type Difficulty,
} from "./challenge.ts";
import type { TrailPoint } from "./atmosphere.ts";

const get = (id: string) => document.getElementById(id)!;
const canvas = (id: string) => get(id) as HTMLCanvasElement;
const input = (id: string) => get(id) as HTMLInputElement;
const dialog = document.querySelector("dialog")!;
const worker = new Worker(new URL("./worker.ts", import.meta.url), {
  type: "module",
});
// Buttons need the first state. Until it arrives, clicks would act on nothing.
const stage = document.querySelector("main")!;
stage.inert = true;
let run = newRun(),
  kept: { log: Log; world: number } | undefined;
let storageEnabled = true,
  lastAuto = "",
  // Moved to resumed once the worker accepts the record, never on a failed load.
  resuming: AutoSave | undefined,
  resumed: AutoSave | undefined,
  seenSlot: Log | undefined;
setInterval(() => {
  if (storageEnabled && state?.tick) send("auto");
}, 5000);
const send = (type: string, data: object = {}) =>
  worker.postMessage({ type, ...data });
const buttons = (selector: string) =>
  document.querySelectorAll<HTMLButtonElement>(selector);
createIcons({
  icons: {
    Sprout,
    Maximize,
    PanelRight,
    SlidersHorizontal,
    FlaskConical,
    History,
    Download,
    Upload,
    CircleHelp,
    Plus,
    GitFork,
    Minus,
    Scan,
    MousePointer2,
    Apple,
    Eraser,
    Sun,
    StepForward,
    RotateCcw,
  },
});
type State = {
  challenge: {
    goal: Goal;
    daily?: number;
    id: Challenge;
    level: Difficulty;
    remaining: number;
    result: string;
  } | null;
  worlds: Frame[];
  config: Config;
  tick: number;
  fork: number | null;
  speed: number;
  archives: number[];
  edits: number;
};
let state: State,
  side = 0,
  selected = 0,
  family = 0,
  following = false,
  tab = "animal",
  tool = "pick",
  rate = 1;
let recent: Map<number, number[]>[] = [];
let dead: Archive[] = [],
  members: Map<number, Animal>[] = [],
  tour = "",
  waiting = false;
const all = (i: number) => [...dead[i].since(), ...state.worlds[i].animals];
const cause = (a: Animal) =>
  !a.died
    ? "存活"
    : a.captured
      ? "遭捕食"
      : a.energy <= 0
        ? "能量耗盡"
        : "壽終";
let current: Animal | undefined;
let lastSeen: Animal | undefined;
let scrubbing = false;
const view = { ...whole };
const pointers: (number[] | null)[] = [null, null];
const world = () => state.worlds[side];
let timeout = 0,
  replaying = false;
function tip(text: string) {
  get("tip").textContent = text;
  clearTimeout(timeout);
  timeout = window.setTimeout(() => (get("tip").textContent = ""), 3600);
}
function fit() {
  Object.assign(view, whole);
  following = false;
}
function focus(id: number) {
  selected = id;
  tab = "animal";
  following = false;
  family = 0;
  lastSeen = undefined;
}
function choose(index: number) {
  if (side !== index) {
    side = index;
    focus(0);
  }
}
function download(data: string, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob(["\ufeff", data], { type: "text/plain;charset=utf-8" }),
  );
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}
function modal(html: string) {
  // A different view can replace an open dialog before a probe arrives.
  probe++;
  stopBrain();
  send("speed", { value: 0 });
  get("modal").innerHTML = html;
  dialog.showModal();
}
let range = 400;
function bars(id: string, genes = false) {
  chart(state, id, genes, range);
}
get("period").onchange = () => {
  range = Number(input("period").value);
  bars("chart");
};
get("png").onclick = () => {
  paint();
  exportCard(state, range);
};
const fieldBox = document.querySelector<HTMLElement>(".worlds")!;
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
let received = 0,
  lastPanel = 0;
onScenery(paint);
const schedule = frameScheduler(
  () => !!state?.speed && !reduced.matches && !document.hidden,
  paint,
);
reduced.addEventListener("change", schedule);
document.addEventListener("visibilitychange", schedule);
import { Activity, Journal, populationTotals } from "./journal.ts";
const book = new Journal();
const activity = [new Activity(), new Activity()];
type Cue = { x: number; y: number; tick: number; kind: string };
const cues: Cue[][] = [[], []];
const identity = (id: number) =>
  JSON.stringify([state.config, side, side ? state.fork : null, id]);
let heatState: State | undefined;
let heatMode = "off";
let heatLayers: { bins: Uint32Array; max: number }[] = [];
let trail:
  | { side: number; id: number; tick: number; points: TrailPoint[] }
  | undefined;
function paint() {
  if (!state) return;
  const mode = input("heatMode").value;
  if (heatMode !== mode || (mode !== "off" && heatState !== state)) {
    heatState = state;
    heatMode = mode;
    const key = get("heatKey");
    key.hidden = mode === "off";
    heatLayers = [];
    if (mode !== "off") {
      const layers = state.worlds.map((w, i) =>
        mode === "activity"
          ? activity[i].total
          : density(w, dead[i], mode as HeatMode),
      );
      const max = Math.max(...layers.map((bins) => Math.max(...bins)));
      heatLayers = layers.map((bins) => ({ bins, max }));
      const text = max
        ? (mode === "activity" ? "近一天畫面取樣累計 · " : "") +
          "每格計數 · 無色 0，紅色 " +
          max +
          (layers.length > 1 ? " · 兩島同尺度" : "")
        : "這段時間沒有可顯示的點位。";
      if (key.textContent !== text) key.textContent = text;
    }
  }
  if (current && following) {
    view.x = current.x;
    view.y = current.y;
  }
  const showAtmosphere = input("atmosphere").checked || !!film;
  const tracked =
    showAtmosphere && !reduced.matches
      ? world().animals.find((a) => a.id === selected)
      : undefined;
  if (tracked) {
    const tick = world().tick;
    if (
      !trail ||
      trail.side !== side ||
      trail.id !== tracked.id ||
      tick < trail.tick
    )
      trail = { side, id: tracked.id, tick: -1, points: [] };
    if (tick !== trail.tick) {
      trail.tick = tick;
      trail.points.push({ x: tracked.x, y: tracked.y });
      if (trail.points.length > 24) trail.points.shift();
    }
  } else trail = undefined;
  // At full view one finger scrolls the page. Zoomed in, it moves the map.
  fieldBox.classList.toggle("zoomed", view.z > 1 && tool === "pick");
  state.worlds.forEach((w, i) =>
    draw(
      canvas(i ? "B" : "A"),
      w,
      view,
      i === side ? selected : 0,
      family,
      tool,
      pointers[i],
      reduced.matches
        ? 0
        : w.tick * 50 +
            (state.speed && !w.done
              ? Math.min(50, performance.now() - received) * state.speed
              : 0),
      state.config.seed,
      input("fieldMode").value,
      film ? undefined : heatLayers[i],
      showAtmosphere
        ? {
            motion: !reduced.matches,
            cues: cues[i],
            cold: state.config.daily && w.day > 12 && w.day <= 15,
            trail: i === side ? (trail?.points ?? []) : [],
          }
        : undefined,
    ),
  );
}
function inspector() {
  const w = world();
  const a = current ?? lastSeen;
  const box = get("inspect");
  buttons("[data-tab]").forEach((btn) => {
    const active = btn.dataset.tab === tab;
    btn.classList.toggle("on", active);
    btn.setAttribute("aria-pressed", String(active));
  });

  if (tab === "events") {
    box.innerHTML =
      "<h2>近期事件</h2><small>每日首筆出生與死亡 · 環境變動</small>" +
      w.events.map((e) => "<p>" + e + "</p>").join("");
    return;
  }
  if (!a) {
    box.innerHTML = "<h2>島上已無生物</h2>可從歷史回到過去，或重開同一個世界。";
    return;
  }
  if (tab === "family") {
    const relatives = w.animals.filter((b) => b.family === a.family);
    const records = recent[side].get(a.family) ?? [];
    const key = [side, a.family, records.at(-1), relatives.length].join("/");
    if (box.querySelector(".member") && box.dataset.tree === key) return;
    const tree = [...relatives];
    for (const index of records.slice(-Math.max(1, 30 - relatives.length)))
      tree.push(dead[side].read(index)!);
    tree.sort((x, y) => x.id - y.id);
    box.dataset.tree = key;
    box.innerHTML =
      "<h2>家族 #" +
      a.family +
      " · " +
      relatives.length +
      ' 隻存活</h2><button id="openTree">探索完整家族樹</button><p>近期成員 · 箭頭左側為親代。</p>' +
      tree
        .slice(0, 30)
        .map(
          (b) =>
            '<button class="member ' +
            (b.died ? "past" : "") +
            '" data-id="' +
            b.id +
            '">G' +
            b.generation +
            "　" +
            (b.parent ? "#" + b.parent + " → " : "") +
            "#" +
            b.id +
            " · " +
            cause(b) +
            "</button>",
        )
        .join("");
    return;
  }
  const stat = (name: string, value: string) =>
    '<div class="row"><span>' + name + "</span><b>" + value + "</b></div>";
  const portrait =
    '<div class="portrait"><canvas id="animal" width="170" height="150"></canvas><div><h2>生物 #' +
    a.id +
    "<span id=nickname></span></h2><small>第 " +
    a.generation +
    " 代　·　" +
    (!current
      ? cause(a) + " · 第 " + ((a.died ?? w.tick) / DAY).toFixed(2) + " 天"
      : a.target >= 0
        ? "正在覓食"
        : "探索中") +
    "</small></div></div>";
  const html =
    portrait +
    stat(
      "狀態",
      !current
        ? "生命結束"
        : a.energy < 15
          ? "低能量 · 急需食物"
          : a.energy < 35
            ? "飢餓"
            : a.energy >= a.threshold
              ? "能量達繁殖門檻"
              : "累積繁殖能量",
    ) +
    stat("能量", Math.round(a.energy) + " / 120") +
    '<meter min="0" max="120" value="' +
    a.energy +
    '"></meter>' +
    stat("年齡", (((a.died ?? w.tick) - a.born) / DAY).toFixed(1) + " 天") +
    stat(
      "親代 / 子代",
      (a.parent ? "#" + a.parent : "創始者") + " / " + a.children + " 隻",
    ) +
    "<h3>遺傳性狀</h3>" +
    stat("最大速度", a.speed.toFixed(2) + " 格 / 日") +
    stat("感知半徑", a.sight.toFixed(2) + " 格") +
    stat("繁殖門檻", a.threshold.toFixed(1)) +
    stat(
      w.env ? "基準每日消耗" : "每日消耗",
      cost(a, state.config.sightCost).toFixed(2),
    ) +
    stat("出生 / 家族", (a.born / DAY).toFixed(2) + " 天 · #" + a.family) +
    '<button id="decision">查看感知與決策</button>' +
    '<div class="pair"><button id="track" class="' +
    (following ? "on" : "") +
    '">' +
    (following ? "停止跟隨" : "跟隨個體") +
    '</button><button id="lineage" class="' +
    (family ? "on" : "") +
    '">' +
    (family ? "全部家族" : "追蹤家族") +
    '</button></div><button id="track-child">跟隨最新存活子代</button>';
  if (!get("animal") || box.dataset.id !== String(a.id)) {
    box.innerHTML = html;
    box.dataset.id = String(a.id);
  } else {
    const fragment = document.createElement("div");
    fragment.innerHTML = html;
    const slots = box.querySelectorAll("b,small,button");
    fragment.querySelectorAll("b,small,button").forEach((el, i) => {
      slots[i].textContent = el.textContent;
      slots[i].className = el.className;
    });
    box.querySelector("meter")!.value = a.energy;
  }
  get("nickname").textContent = " " + (book.data.names[identity(a.id)] ?? "");
  const c = canvas("animal").getContext("2d")!;
  c.clearRect(0, 0, 170, 150);
  c.save();
  c.translate(85, 90);
  creature(c, a, 43, w.tick * 50);
  c.restore();
}
// Which ending is on screen, and which one was closed.
let endingShown = "",
  endingClosed = "";
const endingKey = () =>
  state.worlds.every((w) => w.done)
    ? [run, ...state.worlds.map((w) => w.tick)].join("/")
    : "";
function showEnding() {
  const key = endingKey(),
    visible = !!key && key !== endingClosed;
  get("ending").hidden = !visible;
  if (!visible || key === endingShown) return;
  endingShown = key;
  const { title, lines, back, backLabel } = ending(
    state.worlds,
    dead,
    cause,
    state.fork,
  )!;
  get("ending-title").textContent = title;
  get("ending-text").replaceChildren(
    ...lines.map((line) => {
      const p = document.createElement("p");
      p.textContent = line;
      return p;
    }),
  );
  get("ending-back").textContent = backLabel;
  get("ending-back").dataset.tick = String(back);
}
let lastChart = 0;
function updateChallengeReview() {
  const list = get("challenge-records");
  const history = state.worlds[0].history;
  if (list.childElementCount === Math.floor(state.tick / (10 * DAY))) return;
  const rows = history.filter((row) => row.day > 0 && row.day % 10 === 0);
  if (list.childElementCount === rows.length) return;
  let previous = state.config.count;
  list.replaceChildren(
    ...rows.map(({ day, count }) => {
      const item = document.createElement("li");
      const delta = count - previous;
      previous = count;
      const change = delta === 0 ? "持平" : (delta > 0 ? "+" : "") + delta;
      item.textContent = `第 ${day} 天 · ${count} 隻（${change}）`;
      return item;
    }),
  );
}
let logged = false;
function render() {
  if (!state) return;
  const challenge = state.challenge;
  get("challenge-panel").hidden = !challenge;
  const review = get("challenge-review") as HTMLDetailsElement;
  review.hidden = !challenge || state.tick < 10 * DAY;
  if (review.hidden && review.open) review.open = false;
  const summary = get("challenge-score");
  summary.hidden = !challenge || challenge.result === "進行中";
  get("record-view").hidden = summary.hidden;
  if (challenge) {
    const feedLimit = levels[challenge.level].feeds;
    if (summary.hidden) summary.textContent = "";
    else if (!summary.textContent) {
      const n = state.worlds[0].animals.length;
      const { rank, score } = grade(
        state.tick,
        n,
        challenge.remaining,
        challenge.level,
        challenge.goal.days * DAY,
        challenge.result === "挑戰成功",
      );
      const best =
        challenge.daily || challenge.id === "custom"
          ? null
          : bestScore(challenge.id, challenge.level, score);
      if (!logged) {
        book.finish(
          challenge.daily
            ? "每日 " + challenge.daily
            : challenge.id === "custom"
              ? customTitle(challenge.goal)
              : challenges[challenge.id].title,
          levels[challenge.level].title,
          score,
          rank,
        );
        const island = state.worlds[0];
        const values = island.history.map((h) => h.count);
        if (island.tick % DAY) values.push(island.animals.length);
        const key = [
          challenge.id,
          challenge.level,
          state.config.seed,
          challenge.goal.days,
          challenge.goal.minimum,
          challenge.goal.food,
        ].join(".");
        plot(canvas("run-plot"), values, compareRun(key, values, score));
        if (
          rank === "S" ||
          (challenge.remaining === feedLimit && challenge.result === "挑戰成功")
        ) {
          if (rank === "S") book.data.items["完美適應"] = "已解鎖";
          if (
            challenge.remaining === feedLimit &&
            challenge.result === "挑戰成功"
          )
            book.data.items["自給自足"] = "已解鎖";
          book.save();
        }
        logged = true;
      }
      summary.textContent = `本輪 ${rank} 級 · ${score} 分 ｜ 存活 ${n} 隻 · 用掉 ${feedLimit - challenge.remaining} 次補食 ｜ ${challenge.daily ? "每日挑戰" : challenge.id === "custom" ? customTitle(challenge.goal) : best === undefined ? "無法儲存紀錄" : "同難度最佳 " + best + " 分"}`;
    }
    updateChallengeReview();
    get("challenge-status").textContent =
      (challenge.daily ? "每日 " + challenge.daily + " · " : "") +
      challenges[challenge.id].title +
      " · " +
      (state.tick / DAY).toFixed(1) +
      "／" +
      challenge.goal.days +
      " 天 · 剩餘補食 " +
      challenge.remaining +
      " 次 · " +
      challenge.result +
      " · " +
      levels[challenge.level].title;
    const delta = state.worlds[0].animals.length - state.config.count;
    get("challenge-change").textContent = delta
      ? `比開局${delta > 0 ? "多" : "少"} ${Math.abs(delta)} 隻`
      : "族群與開局相同";
    get("challenge-food").textContent =
      "●".repeat(challenge.remaining) +
      "○".repeat(feedLimit - challenge.remaining);
    (get("challenge-advance") as HTMLButtonElement).disabled =
      challenge.result !== "進行中";
    (get("challenge-progress") as HTMLProgressElement).max =
      challenge.goal.days;
    get("mission").textContent = mission(challenge.id, challenge.goal);
    (get("challenge-progress") as HTMLProgressElement).value = state.tick / DAY;
  }
  if (!state.worlds[side]) side = 0;
  const w = world();
  if (!selected && w.animals.length) {
    const center = w.animals.reduce((a, b) =>
      Math.hypot(b.x - 80, b.y - 50) < Math.hypot(a.x - 80, a.y - 50) ? b : a,
    );
    selected = center.id;
  }
  if (!selected && !w.animals.length)
    selected = dead[side].read(dead[side].length - 1)?.id ?? 0;
  current = w.animals.find((a) => a.id === selected);
  lastSeen =
    current ??
    (lastSeen?.died && lastSeen.id === selected
      ? lastSeen
      : dead[side].find(selected));
  get("seasonBar").hidden = !w.env;
  if (w.env)
    updateWeather(w, side, state.worlds.length === 2, input("fieldMode").value);
  showEnding();
  get("switch").hidden = state.worlds.length === 1;
  get("switch").textContent = side ? "查看 A 島" : "查看 B 島";
  get("stop").textContent = w.rain === 0 ? "恢復再生" : "停止再生";
  updateTour();
  get("B").parentElement!.hidden = state.worlds.length === 1;
  get("fork").hidden = state.worlds.length === 2;
  const name = state.worlds.length === 2 ? "雙島對照" : "翡翠島";
  get("title").textContent = name;
  // The seed tells several open worlds apart in the tab bar and in the history.
  document.title = name + " · 種子 " + state.config.seed + "｜EvoWorld";
  get("seed").textContent =
    "SEED " +
    state.config.seed +
    "   /   " +
    (state.config.brain ? "神經控制" : "自然演化") +
    (state.config.habitat === "oasis"
      ? " · 綠洲"
      : state.config.habitat === "sparse"
        ? " · 稀少資源"
        : "") +
    (state.config.crowd ? " · 大型族群" : "");
  const stats = [
    ["存活", w.animals.length],
    ["食物", w.food.length],
    ["今日出生", w.births],
    ["今日死亡", w.deaths],
  ];
  const ecosystem = get("ecology-status");
  ecosystem.hidden = !w.ecology;
  if (w.ecology) {
    const hunters = w.animals.filter((a) => a.species === "hunter").length;
    const text =
      "草食者 " +
      (w.animals.length - hunters) +
      " 隻 · 獵手 " +
      hunters +
      " 隻 · 累計捕食 " +
      w.ecology.kills +
      " 次 · 循環再生 " +
      w.ecology.recycled +
      " 株";
    if (ecosystem.textContent !== text) ecosystem.textContent = text;
  }
  const counters = get("stats").querySelectorAll("strong");
  if (counters.length)
    stats.forEach(([, n], i) => {
      if (counters[i].textContent !== String(n))
        counters[i].textContent = String(n);
    });
  else
    get("stats").innerHTML = stats
      .map(
        ([s, n]) =>
          "<div><small>" + s + "</small><strong>" + n + "</strong></div>",
      )
      .join("");
  state.worlds.forEach((island, i) => {
    const label = get(i ? "labelB" : "labelA");
    label.textContent =
      (i ? "B" : "A") +
      " 島 · " +
      (island.done
        ? island.animals.length
          ? "達上限"
          : "已滅絕"
        : island.env
          ? (island.env.corridor ? "陸橋開放" : "陸橋關閉") +
            " · 定居 " +
            island.env.total
          : island.rain === 0
            ? "停止再生"
            : island.rain < 1
              ? "乾旱"
              : "正常降雨") +
      " · " +
      island.animals.length +
      " 隻";
    label.className = side === i ? "active" : "";
  });
  get("rain").querySelector("span")!.textContent = w.rain < 1 ? "降雨" : "乾旱";
  get("tick").textContent = "第 " + state.tick + " 步";
  if (!scrubbing)
    get("day").textContent =
      "第 " + (Math.floor(state.tick / 20) / 10).toFixed(1) + " 天";
  if (!scrubbing) {
    input("scrub").max = String(state.tick);
    input("scrub").value = String(state.tick);
  }
  const playing = String(Boolean(state.speed));
  if (get("play").dataset.running !== playing) {
    get("play").replaceChildren(createElement(state.speed ? Pause : Play));
    get("play").dataset.running = playing;
  }
  buttons("[data-speed]").forEach((b) => {
    const active = Number(b.dataset.speed) === rate;
    b.classList.toggle("on", active);
    b.setAttribute("aria-pressed", String(active));
  });
  inspector();
  if (!state.speed || reduced.matches) paint();
  if (!state.speed || performance.now() - lastChart > 350) {
    lastChart = performance.now();
    bars("chart");
    bars("genes", true);
    const count = w.animals.length;
    const before = w.history.at(-2)?.count;
    const notice = !count
      ? ""
      : count <= 10
        ? "瀕臨滅絕 · 族群剩下 10 隻以內"
        : w.food.length < count / 5
          ? "食物不足 · 食物少於族群的五分之一"
          : before && count >= before * 1.3
            ? "族群快速成長 · 較前一日增加至少 30%"
            : "";
    const alert = get("population-alert");
    const message = notice ? (side ? "B" : "A") + " 島 · " + notice : "";
    if (alert.textContent !== message) {
      alert.textContent = message;
      alert.hidden = !message;
    }
    get("legend").innerHTML =
      state.worlds.length > 1
        ? '● A 島　<span class="island-b">● B 島</span>'
        : "● A 島";
  }
}
function loadFailure(id: string, name: string) {
  const loading = get(id + "Loading");
  if (!loading || !dialog.open) return;
  loading.textContent = name + "載入失敗，請確認網路。";
  const retry = document.createElement("button");
  retry.textContent = "重試" + name;
  retry.className = "primary";
  retry.onclick = () => get(id).click();
  loading.after(retry);
  retry.focus();
}
get("society").onclick = async () => {
  modal('<p id="societyLoading" role="status">載入群體實驗…</p>');
  try {
    const { society } = await import("./societyView.ts");
    if (!dialog.open || !get("societyLoading")) return;
    const dispose = society(get("modal"), download);
    dialog.addEventListener("close", dispose, { once: true });
  } catch {
    loadFailure("society", "群體實驗");
  }
};
get("wild").onclick = async () => {
  modal('<p id="wildLoading" role="status">準備遠征…</p>');
  try {
    const { mountWild } = await import("./wildView.ts");
    if (!dialog.open || !get("wildLoading")) return;
    dialog.addEventListener("close", mountWild(get("modal")), {once:true});
  } catch { loadFailure("wild","野境遠征"); }
};
get("studio").onclick = async () => {
  modal('<p id="studioLoading" role="status">載入研究室…</p>');
  try {
    const { studio } = await import("./studio.ts");
    if (!dialog.open || !get("studioLoading")) return;
    const dispose = studio(get("modal"), download);
    dialog.addEventListener("close", dispose, { once: true });
  } catch {
    loadFailure("studio", "研究室");
  }
};
get("insights").onclick = () => send("insights");
let receive: ReturnType<typeof lineage> | undefined;
dialog.addEventListener("close", () => {
  if (!dialog.open) {
    stopBrain();
    probe++;
    receive = undefined;
    get("modal").replaceChildren();
  }
});
get("tree").onclick = () => {
  if (!selected) return;
  modal("");
  receive = lineage(
    get("modal"),
    side,
    selected,
    state.fork,
    send,
    (i, id) => {
      choose(i);
      focus(id);
      following = true;
      view.z = Math.max(view.z, 2.5);
      render();
    },
    (island, id) => {
      receive = undefined;
      choose(island);
      focus(id);
      render();
      inspectBrain();
    },
  );
};
let probe = 0,
  playingBrain = false,
  brainTimer = 0;
function stopBrain() {
  playingBrain = false;
  clearTimeout(brainTimer);
}
function inspectBrain(next = false) {
  if (!dialog.open) modal('<p role="status">讀取決策…</p>');
  if (next) send("step");
  send("probe", { id: selected, side, probe: ++probe });
}
get("neuroDemo").onclick = () => {
  modal(
    '<h2>親子如何做決策？</h2><p>從第 601 步查看 #121 和親代 #6。原世界保留在歷史。</p><button class="primary" id="bStart">開始神經實驗</button>',
  );
  get("bStart").onclick = () => {
    dialog.close();
    send("neuroDemo");
  };
};
worker.onmessage = ({ data }) => {
  if (data.timeline) {
    if (dialog.open) return;
    modal("");
    dialog.setAttribute("aria-labelledby", "timeline-heading");
    dialog.addEventListener(
      "close",
      () => dialog.removeAttribute("aria-labelledby"),
      { once: true },
    );
    showTimeline(
      get("modal"),
      state.worlds,
      state.tick,
      data.timeline,
      side,
      (tick) => {
        dialog.close();
        send("seek", { tick, timeline: true });
      },
    );
    return;
  }
  if (data.positionBrain) {
    choose(data.positionBrain.side);
    focus(data.positionBrain.id);
    render();
    inspectBrain();
    return;
  }
  if (data.demoBrain) {
    focus(121);
    render();
    inspectBrain();
    return;
  }
  if (data.probe) {
    if (
      dialog.open &&
      data.probe === probe &&
      data.side === side &&
      data.requestedId === selected
    ) {
      const prior = document.activeElement?.id;
      const node = get("bNode") as HTMLSelectElement | null;
      const previousNode = node?.value;
      const scroll = dialog.scrollTop;
      showBrain(
        get("modal"),
        data,
        download,
        () => {
          stopBrain();
          inspectBrain(true);
        },
        () => {
          stopBrain();
          get("tree").click();
        },
      );
      if (previousNode && get("bNode")) {
        const select = get("bNode") as HTMLSelectElement;
        select.value = previousNode;
        select.dispatchEvent(new Event("change"));
        dialog.scrollTop = scroll;
      }
      if (data.animal?.died || world().done || !get("bAuto")) stopBrain();
      const auto = get("bAuto") as HTMLButtonElement | null;
      if (auto) {
        auto.disabled = !!data.animal?.died || world().done;
        auto.textContent = playingBrain ? "暫停單步" : "自動單步";
        auto.onclick = () => {
          if (playingBrain) {
            stopBrain();
            auto.textContent = "自動單步";
          } else {
            playingBrain = true;
            inspectBrain(true);
          }
        };
        if (playingBrain)
          brainTimer = window.setTimeout(() => {
            if (dialog.open && get("bAuto") && playingBrain) inspectBrain(true);
          }, 200);
      }
      if (
        prior === "bNode" ||
        prior === "bNext" ||
        prior === "bAuto" ||
        !playingBrain
      )
        get(prior === "bNext" || prior === "bAuto" ? prior : "bNode")?.focus({
          preventScroll: true,
        });
    }
    return;
  }
  if (data.request) {
    receive?.(data);
    return;
  }
  if (data.auto) {
    const log: Log = data.auto;
    if (!storageEnabled) return;
    const mark = JSON.stringify([log.config, log.tick, log.commands.length]);
    // An idle tab must not look like the latest session.
    if (mark === lastAuto || !worthKeeping(log)) return;
    lastAuto = mark;
    if (kept && separate(kept.log, log, data.world !== kept.world))
      run = newRun();
    kept = { log, world: data.world };
    keepAuto(run, log, resumed).catch(() => {
      storageEnabled = false;
      tip("無法自動存檔，請下載 JSON 保留進度。");
    });
    return;
  }
  if (data.error) {
    resuming = undefined;
    get("history").removeAttribute("disabled");
    tip(data.error);
    return;
  }
  if (data.events) {
    download(JSON.stringify(data.events, null, 2), "events.json");
    return;
  }
  if (data.slot) {
    saveSlot(data.slot, data.save, seenSlot)
      .then((saved) =>
        tip(
          saved
            ? "已儲存至此裝置"
            : "這個位置剛被其他分頁更新，沒有覆寫。請重新開啟歷史確認。",
        ),
      )
      .catch(() => tip("無法儲存，請下載 JSON。"))
      .finally(() => get("history").removeAttribute("disabled"));
    return;
  }
  if (data.save) {
    download(JSON.stringify(data.save), "EvoWorld-" + data.save.tick + ".json");
    return;
  }
  if (data.replaying) {
    tip(
      "正在重算第 " +
        Math.floor(data.replaying / DAY) +
        " 天，共 " +
        Math.ceil(data.of / DAY) +
        " 天",
    );
    replaying = true;
    return;
  }
  const priorEnergy = state?.worlds.map((w) =>
    input("atmosphere").checked
      ? w.animals.find((a) => a.id === selected)?.energy
      : undefined,
  );
  data.worlds = data.worlds.map(
    (w: (Frame | Packed) & { dead: Animal[] }, i: number) => {
      if ("moved" in w)
        return { ...w, ...unpack(w, state.worlds[i], members[i], w.dead) };
      members[i] = new Map(w.animals.map((a) => [a.id, a]));
      return w;
    },
  );
  data.worlds.forEach(
    (w: Frame & { reset: boolean; dead: Animal[] }, i: number) => {
      const prev = state?.worlds[i];
      if (w.reset || !prev || prev.tick > w.tick) {
        activity[i] = new Activity();
        cues[i] = [];
      } else if (input("atmosphere").checked && prev.tick < w.tick) {
        cues[i] = cues[i].filter((c) => w.tick - c.tick < 18);
        for (const a of w.dead.slice(-20))
          cues[i].push({ x: a.x, y: a.y, tick: w.tick, kind: "death" });
        const a = w.animals.find((a) => a.id === selected);
        const before = priorEnergy?.[i];
        if (a && before !== undefined && a.energy > before + 1)
          cues[i].push({ x: a.x, y: a.y, tick: w.tick, kind: "meal" });
      }
      activity[i].sample(w);
      if (
        w.reset ||
        !prev ||
        Math.floor(w.day) !== Math.floor(prev.day) ||
        w.births !== prev.births
      )
        book.observe(
          w,
          data.config.seed,
          populationTotals(
            data.config.count,
            w.animals.length,
            (w.reset ? 0 : dead[i].length) + w.dead.length,
          ).births,
        );
    },
  );
  dead = data.worlds.map((w: { dead: Animal[]; reset: boolean }, i: number) => {
    const list = w.reset ? new Archive() : dead[i];
    if (w.reset) recent[i] = new Map();
    for (const a of w.dead) {
      if (!recent[i].has(a.family)) recent[i].set(a.family, []);
      const records = recent[i].get(a.family)!;
      records.push(list.length);
      if (records.length > 30) records.shift();
      list.append(a);
    }
    return list;
  });
  if (data.worlds.some((w: { reset: boolean }) => w.reset)) trail = undefined;
  if (data.worlds[0].reset) {
    if (replaying) tip("");
    replaying = false;
    if (resuming) resumed = resuming;
    resuming = undefined;
    focus(0);
    fit();
    side = 0;
    rate = 1;
    get("inspect").replaceChildren();
    if (!waiting) tour = "";
    waiting = false;
  } else if (data.worlds[1]?.reset) {
    // A queued single-island frame can arrive after clicking Fork.
    choose(1);
    fit();
    tip(
      data.config.seasonal &&
        data.worlds[0].env.corridor !== data.worlds[1].env.corridor
        ? "只改陸橋通行，兩島維持相同降雨設定。"
        : "食物再生機率 · A 島 " +
            chance(data.worlds[0].rain) +
            "，B 島 " +
            chance(data.worlds[1].rain) +
            "。",
    );
  }
  received = performance.now();
  data.worlds.forEach((w: Frame, i: number) => {
    // The other island keeps running, so only mention it once.
    if (
      data.worlds.length > 1 &&
      w.done &&
      !w.animals.length &&
      state?.worlds[i]?.animals.length &&
      !data.worlds[1 - i].done
    )
      tip("AB"[i] + " 島族群已滅絕，" + "AB"[1 - i] + " 島繼續模擬。");
  });
  const skip =
    state?.speed &&
    data.speed === state.speed &&
    state.worlds.length === data.worlds.length &&
    !data.worlds[0].reset &&
    !reduced.matches &&
    received - lastPanel < 100 &&
    tab !== "family" &&
    !tour;
  if (
    !data.challenge ||
    data.challenge.result === "進行中" ||
    data.worlds[0].reset
  )
    logged = false;
  state = data;
  stage.inert = false;
  if (data.environment) {
    modal("");
    openEnvironment(
      get("modal"),
      data.environment,
      state.worlds,
      dead,
      (i, id) => {
        choose(i);
        focus(id);
        render();
        const saved = get("modal").firstElementChild!;
        const scroll = dialog.scrollTop;
        dialog.close();
        dialog.addEventListener(
          "close",
          () => {
            get("tree").click();
            dialog.addEventListener(
              "close",
              () => {
                if (!following && state.config.seasonal) {
                  modal("");
                  get("modal").replaceChildren(saved);
                  dialog.scrollTop = scroll;
                }
              },
              { once: true },
            );
          },
          { once: true },
        );
      },
    );
  }
  if (data.commands) {
    modal("");
    openInsights(data, dead, get("modal"));
  }
  if (film) direct();
  schedule();
  if (skip) {
    current = world().animals.find((a) => a.id === selected);
    return;
  }
  lastPanel = received;
  render();
};
worker.onerror = () => {
  get("history").removeAttribute("disabled");
  get("worker-recovery").hidden = false;
  get("reload-world").onclick = () => location.reload();
};
function zoom(factor: number) {
  view.z = clamp(view.z * factor, 1, 7);
  if (view.z === 1 && !following) Object.assign(view, whole);
  paint();
}
for (const [i, c] of [canvas("A"), canvas("B")].entries()) {
  function position(e: PointerEvent) {
    const rect = c.getBoundingClientRect(),
      u = unit(c, view);
    return [
      view.x + (e.clientX - rect.left - rect.width / 2) / u,
      view.y + (e.clientY - rect.top - rect.height / 2) / u,
    ];
  }
  let start: number[] | null = null,
    grip: Grip | null = null;
  const fingers = new Map<number, Point>();
  const pair = () => [...fingers.values()] as unknown as Grip["points"];
  c.onpointerdown = (e) => {
    choose(i);
    c.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    start = fingers.size === 1 ? [e.clientX, e.clientY, view.x, view.y] : null;
    grip = fingers.size === 2 ? { view: { ...view }, points: pair() } : null;
    if (grip) following = false;
  };
  c.onpointermove = (e) => {
    if (fingers.has(e.pointerId))
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (grip) {
      const rect = c.getBoundingClientRect();
      Object.assign(
        view,
        pinch(grip, pair(), unit(c, whole), [
          rect.left + rect.width / 2,
          rect.top + rect.height / 2,
        ]),
      );
      paint();
      return;
    }
    pointers[i] = position(e);
    if (
      start &&
      tool === "pick" &&
      Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 4
    ) {
      following = false;
      view.x = clamp(start[2] - (e.clientX - start[0]) / unit(c, view), 0, 160);
      view.y = clamp(start[3] - (e.clientY - start[1]) / unit(c, view), 0, 100);
    }
    paint();
  };
  c.onpointerup = (e) => {
    // The finger left over from a pinch must not select or edit anything.
    const from = start;
    release(e);
    if (!from) return;
    const [x, y] = position(e);
    if (tool !== "pick") {
      if (x >= 0 && x < 160 && y >= 0 && y < 100)
        send("edit", { side: i, kind: tool, x, y });
    } else if (
      Math.hypot(e.clientX - from[0], e.clientY - from[1]) < 5 &&
      world().animals.length
    ) {
      const distance = (a: Animal) => Math.hypot(x - a.x, y - a.y);
      focus(
        world().animals.reduce((a, b) => (distance(a) < distance(b) ? a : b))
          .id,
      );
    }
    render();
  };
  c.onpointerleave = () => {
    pointers[i] = null;
    paint();
  };
  c.onpointercancel = (e) => {
    release(e);
    pointers[i] = null;
  };
  function release(e: PointerEvent) {
    fingers.delete(e.pointerId);
    start = grip = null;
  }
  // Keeps the browser from scrolling the page while two fingers are down.
  for (const type of ["touchstart", "touchmove"] as const)
    c.addEventListener(
      type,
      (e) => {
        if (e.touches.length > 1 && e.cancelable) e.preventDefault();
      },
      { passive: false },
    );
  c.onwheel = (e) => {
    e.preventDefault();
    zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2);
  };
}
buttons("[data-tool]").forEach(
  (b) =>
    (b.onclick = () => {
      tool = b.dataset.tool!;
      buttons("[data-tool]").forEach((el) => {
        const active = el === b;
        el.classList.toggle("on", active);
        el.setAttribute("aria-pressed", String(active));
      });
      paint();
    }),
);
buttons("[data-tab]").forEach(
  (b) =>
    (b.onclick = () => {
      tab = b.dataset.tab!;
      inspector();
    }),
);
buttons("[data-speed]").forEach(
  (b) =>
    (b.onclick = () => {
      rate = Number(b.dataset.speed);
      send("speed", { value: rate });
    }),
);
get("inspect").onclick = (e) => {
  const el = (e.target as HTMLElement).closest("button");
  if (!el) return;
  if (el.id === "decision" && lastSeen) return inspectBrain();
  if (el.id === "openTree") return get("tree").click();
  if (el.dataset.id) focus(Number(el.dataset.id));
  if (el.id === "track" && current) {
    following = !following;
    if (following) view.z = Math.max(view.z, 2.5);
  }
  if (el.id === "track-child") {
    const child = world().animals.findLast((b) => b.parent === selected);
    if (!child) return tip("目前沒有存活的直系子代。");
    focus(child.id);
    following = true;
    view.z = Math.max(view.z, 2.5);
    tip("正在跟隨子代 #" + child.id);
  }
  if (el.id === "lineage") family = family ? 0 : (lastSeen?.family ?? 0);
  render();
};
get("in").onclick = () => zoom(1.3);
get("out").onclick = () => zoom(1 / 1.3);
get("reset").onclick = () => {
  fit();
  paint();
};
get("rain").onclick = () =>
  send("edit", { side, kind: "rain", value: world().rain < 1 ? 1 : 0.5 });
get("play").onclick = () => {
  if (state.worlds.every((w) => w.done)) {
    endingClosed = "";
    showEnding();
    tip("模擬已經結束，請回到較早的時間或重開。");
    return;
  }
  send("speed", { value: state.speed ? 0 : rate });
};
get("ending-back").onclick = () => {
  send("seek", { tick: Number(get("ending-back").dataset.tick) });
  focus(0);
  tip("可以補食、改變降雨或分岔，再播放看看結果。");
};
get("ending-again").onclick = () => reset(state.config);
get("ending-stats").onclick = () => send("insights");
get("ending-close").onclick = () => {
  endingClosed = endingKey();
  showEnding();
  get("play").focus();
};
get("step").onclick = () => send("step");
let film:
  | {
      view: typeof view;
      id: number;
      follow: boolean;
      family: number;
      tab: string;
      speed: number;
      last: number;
      event: string;
    }
  | undefined;
function direct() {
  if (!film) return;
  const w = world(),
    event = w.events[0] ?? "";
  const fire = w.env?.latestFire;
  if (fire && w.tick - fire.tick < DAY && !reduced.matches) {
    following = false;
    Object.assign(view, { x: fire.x, y: fire.y, z: 2 });
    get("caption-film").textContent =
      "野火 · 第 " +
      (fire.tick / DAY).toFixed(1) +
      " 天 ｜ 損失 " +
      fire.lost +
      " 株";
    film.last = -2 * DAY;
    return;
  }
  const feature = w.animals.find((a) => a.id === selected);
  if (
    !feature ||
    w.tick - film.last >= DAY * 2 ||
    (event !== film.event && w.tick - film.last > DAY / 2)
  ) {
    const star =
      w.animals.findLast((a) => a.born > w.tick - DAY) ??
      w.animals.find((a) => a.species === "hunter") ??
      w.animals[0];
    if (star) {
      focus(star.id);
      following = !reduced.matches;
      if (reduced.matches) fit();
      else view.z = 2.5;
      film.last = w.tick;
    }
  }
  film.event = event;
  get("caption-film").textContent =
    "第 " + Math.floor(w.day) + " 天 · #" + selected + " ｜ " + event;
}
get("cinema").onclick = () => {
  if (film) return;
  film = {
    view: { ...view },
    id: selected,
    follow: following,
    family,
    tab,
    speed: state.speed,
    last: -2 * DAY,
    event: "",
  };
  document.body.classList.add("cinema");
  direct();
  get("exit-film").focus();
  send("speed", { value: state.speed || 1 });
  paint();
};
get("exit-film").onclick = () => {
  if (!film) return;
  document.body.classList.remove("cinema");
  Object.assign(view, film.view);
  focus(film.id);
  following = film.follow;
  family = film.family;
  tab = film.tab;
  send("speed", { value: film.speed });
  film = undefined;
  get("cinema").focus();
  render();
  paint();
};
document.addEventListener(
  "keydown",
  (e) => {
    if (film) {
      if (e.key === "Tab") {
        e.preventDefault();
        get("exit-film").focus();
      }
      if (e.key === "Escape") get("exit-film").click();
      e.stopImmediatePropagation();
    }
  },
  true,
);
get("journal").onclick = () => {
  const w = world(),
    id = selected,
    k = identity(id);
  modal(`<section class="journal"><h2>探索手冊</h2>
  <label>生物 #${id} 暱稱 <input id="alias" maxlength="16"></label>
  <button id="rename">儲存暱稱</button><p id="saved-note" role="status"></p>
  <h3>成就徽章</h3><div id="badges"></div>
  <h3>生物傳奇 · 本島</h3><div id="legends"></div><h3>性狀圖鑑 · 首次觀察</h3><div id="species"></div>
  <h3>世界紀念冊 · ${side ? "B" : "A"} 島</h3><div id="memories"></div>
  <h3>挑戰歷史 · 最近 30 輪</h3><div id="runs"></div></section>`);
  const alias = input("alias");
  alias.value = book.data.names[k] ?? "";
  alias.disabled = !id;
  (get("rename") as HTMLButtonElement).disabled = !id;
  get("saved-note").textContent = book.saved
    ? "保存在這台裝置，清空暱稱可移除。"
    : "無法儲存，僅在本次分頁有效。";
  get("rename").onclick = () => {
    if (alias.value.trim()) book.data.names[k] = alias.value.trim();
    else delete book.data.names[k];
    book.save();
    inspector();
    get("saved-note").textContent = book.saved
      ? "已更新 #" + id + " 的暱稱"
      : "僅在本次分頁有效";
  };
  const row = (target: string, text: string) => {
    const p = document.createElement("p");
    p.textContent = text;
    get(target).append(p);
    return p;
  };
  for (const title of ["百日守望", "繁衍五十", "五代同源"]) {
    const earned = book.data.items[title];
    row(
      "badges",
      (earned ? "◆ " : "◇ ") + title + (earned ? " · 已解鎖" : ""),
    ).classList.toggle("earned", !!earned);
  }
  const population = all(side);
  for (const line of legends(population, w.tick)) row("legends", line);
  const progress = [
    Math.floor(w.day),
    population.length - state.config.count,
    population.reduce((n, a) => Math.max(a.generation, n), 0),
  ];
  get("badges")
    .querySelectorAll("p")
    .forEach((p, i) => {
      const max = [100, 50, 5][i];
      if (!p.classList.contains("earned"))
        p.append(" " + Math.min(progress[i], max) + "/" + max);
    });
  for (const badge of ["完美適應", "自給自足"])
    row(
      "badges",
      book.data.items[badge]
        ? "◆ " + badge + " · 已解鎖"
        : "◇ 隱藏成就 · " + (badge === "完美適應" ? "取得 S 級" : "不補食通關"),
    ).classList.toggle("earned", !!book.data.items[badge]);
  for (const [tag, info] of Object.entries(book.data.items))
    if (info !== "已解鎖") row("species", tag + " ｜ " + info);
  const totals = populationTotals(
    state.config.count,
    w.animals.length,
    dead[side].length,
  );
  const peak = w.history.reduce(
    (a, b) => (a.count > b.count ? a : b),
    w.history[0],
  );
  row(
    "memories",
    "第 " +
      Math.floor(w.day) +
      " 天 · 累計出生 " +
      totals.births +
      "、死亡 " +
      totals.deaths +
      (peak
        ? " · 近期日報高峰 " + peak.count + " 隻（第 " + peak.day + " 天）"
        : ""),
  );
  for (const event of w.events) row("memories", event);
  if (!book.data.runs.length)
    row("runs", "完成一輪生存挑戰後會在這裡顯示成績。");
  book.data.runs.forEach((r, i) => {
    const prior = book.data.runs
      .slice(i + 1)
      .find((p) => p.title === r.title && p.level === r.level);
    const delta = prior ? r.score - prior.score : 0;
    const p = row(
      "runs",
      r.title +
        " · " +
        r.level +
        " · " +
        r.rank +
        " 級 " +
        r.score +
        " 分" +
        (prior ? "（同組 " + (delta > 0 ? "+" : "") + delta + "）" : ""),
    );
    const bar = document.createElement("meter");
    bar.max = 100;
    bar.value = r.score;
    bar.setAttribute("aria-label", "挑戰分數");
    p.append(bar);
  });
};
const customTitle = (g: Goal) =>
  "自訂 " + g.days + " 天 · 至少 " + g.minimum + " 隻與 " + g.food + " 株";
function mission(id: Challenge, g: Goal) {
  if (id === "balance")
    return "第 26～30 天每天維持 50～300 隻、至少 50 株食物";
  if (id === "rescue")
    return "從 36 隻起步，第 20 天達 125 隻，兩種生物都要存活";
  return id === "custom" ? customTitle(g) : "";
}
get("surprise").onclick = () =>
  reset(surprise(crypto.getRandomValues(new Uint32Array(1))[0] >>> 1));
get("challenge-menu").onclick = () => {
  const daily = todaySeed();
  modal(`<h2>生存挑戰</h2>
    <p>一般情境存活 100 天即成功。其他任務依下列目標結算。天數最多 60 分，每 5 隻存活加 1 分（最多 30 分），剩餘補食比例最多 10 分。成功達 90 分為 S、75 分為 A，其餘成功為 B，未完成為 C。</p>
    <label>難度 <select id="difficulty"><option value="easy">簡單 · 8 次補食</option><option selected value="normal">普通 · 5 次補食</option><option value="hard">困難 · 3 次補食</option></select></label>
    <p>最佳分數依情境和難度存在本機。回溯或載入存檔會回到自由模擬。</p>
    <button type="button" data-challenge="drought">長期乾旱 · 綠洲</button>
    <button type="button" data-challenge="scarcity">食物短缺 · 停止再生</button>
    <button type="button" data-challenge="depletion">資源枯竭 · 草原大範圍枯萎，停止再生</button>
    <button type="button" data-challenge="extreme">極端氣候 · 季節災害與開局十天乾旱</button>
    <button id="daily-run">每日挑戰 · ${daily}（UTC）</button>
    <p>極端氣候加上第 5 天野火、12 天後寒流與 20 天後疫病。每天同一種子，成績另記於探索手冊。</p>
    <details class="missions"><summary>進階任務與自訂挑戰</summary>
    <button data-challenge="balance">生態平衡 · 最後五天維持 50～300 隻與至少 50 株食物（共 30 天）</button>
    <button data-challenge="rescue">瀕危物種救援 · 20 天後從 36 隻增至至少 125 隻，保住兩種生物</button>
    <form id="goals"><label>天數 <input required id="days" type="number" min="1" max="365" value="30"></label>
    <label>期末至少幾隻 <input id="minimum" required type="number" min="1" max="500" value="50"></label>
    <label>期末至少幾株 <input id="plants" required type="number" min="0" max="1000" value="20"></label>
    <button type="submit">開始自訂挑戰</button></form></details>
    <p id="best-scores"></p>`);
  const difficulty = get("difficulty") as HTMLSelectElement;
  get("daily-run").onclick = () => {
    dialog.close();
    send("challenge", { id: "extreme", level: difficulty.value, daily });
  };
  get("goals").onsubmit = (e) => {
    e.preventDefault();
    dialog.close();
    send("challenge", {
      id: "custom",
      level: difficulty.value,
      goal: {
        days: input("days").valueAsNumber,
        minimum: input("minimum").valueAsNumber,
        food: input("plants").valueAsNumber,
      },
    });
  };
  const showBest = () => {
    get("best-scores").textContent =
      "個人最佳 ｜ " +
      (Object.keys(challenges).filter((k) => k !== "custom") as Challenge[])
        .map((id) => {
          const n = bestScore(id, difficulty.value as Difficulty);
          return (
            challenges[id].title +
            " " +
            (n === undefined ? "不可用" : n === null ? "尚無紀錄" : n + " 分")
          );
        })
        .join(" · ");
  };
  difficulty.onchange = showBest;
  showBest();
  buttons("button[data-challenge]").forEach((button) => {
    button.onclick = () => {
      dialog.close();
      send("challenge", {
        id: button.dataset.challenge,
        level: difficulty.value,
      });
    };
  });
};
get("share-run").onclick = () => {
  paint();
  card(
    canvas("A"),
    get("challenge-status").textContent!,
    get("challenge-score").textContent!,
    state.config.seed,
  );
};
get("challenge-advance").onclick = () => send("challengeAdvance");
get("challenge-retry").onclick = () => {
  if (state.challenge)
    send("challenge", {
      id: state.challenge.id,
      level: state.challenge.level,
      daily: state.challenge.daily,
      goal: state.challenge.goal,
    });
};
get("challenge-leave").onclick = () => send("leaveChallenge");
input("atmosphere").onchange = paint;
get("fork").onclick = () => {
  if (state.worlds[0].done) {
    tip("此島模擬已結束，請先回溯。");
    return;
  }
  send("fork");
};
function reset(config: Config) {
  side = 0;
  focus(0);
  fit();
  rate = 1;
  send("new", { config });
  dialog.close();
}
get("restart").onclick = () => reset(state.config);
get("envReport").onclick = () => send("environment");
get("fieldMode").onchange = () => {
  render();
  paint();
};
get("heatMode").onchange = paint;
get("timeline").onclick = () => send("timeline");
get("bridge").onclick = () =>
  send("edit", {
    side,
    kind: "corridor",
    value: Number(!world().env?.corridor),
  });
get("splitBridge").onclick = () => send("fork", { corridor: true });
get("dry").onclick = () =>
  send("edit", {
    side,
    kind: "drought",
    value: Number((world().env?.droughtUntil ?? 0) <= world().tick),
  });
get("burn").onclick = () => {
  const a = current ?? world().animals[0];
  if (a) send("edit", { side, kind: "fire", value: 1, x: a.x, y: a.y });
  tip("野火中心 · #" + a?.id + "，影響半徑 12 格");
};
get("expedition").onclick = () => {
  modal(
    '<h2>陸橋能幫助族群度過乾旱嗎？</h2><p>第 20 天只開放 B 島陸橋。兩島從第 30 天起同時乾旱 10 天，觀察至第 100 天或提前終止。</p><p>種子 2048 · 120 隻 · 關閉隨機災害。原世界可從歷史返回。</p><button class="primary" id="runExperiment">開始百日實驗</button>',
  );
  get("runExperiment").onclick = () => {
    dialog.close();
    send("expedition");
    tip("正在計算雙島實驗…");
  };
};
get("new").onclick = () => {
  modal(
    '<h2>建立新世界</h2><form id="setup"><label>棲地 <select id="habitat"><option value="grass">草原</option><option value="oasis">零散綠洲</option><option value="sparse">稀少資源</option></select></label><label><input type="checkbox" id="clone"> 相同基因型起步</label><label>世界種子<input required type="number" id="number" min="0" max="2147483647" value="' +
      Math.floor(Math.random() * 1e6) +
      '"></label><label>族群規模 <select id="size"><option value="">標準 · 最多 2,000 隻</option><option value="crowd">大型 · 食物 16 倍，最多 5,000 隻</option></select></label><label>初始生物數<input required type="number" id="count" min="1" max="500" value="120"></label><label>性狀突變率 (%)<input required type="number" id="mutation" min="0" max="100" value="8"></label><label>模擬模型 <select id="model"><option value="classic">經典單物種</option><option value="ecology">食物鏈 · 草食者與獵手</option><option value="seasonal">季節生態 · 四季與遷徙</option></select></label><div id="seasonOptions" hidden><p>每季 25 天。地形由種子決定，取代棲地預設。</p><label><input id="connected" type="checkbox"> 開放陸橋</label><label><input id="moving" type="checkbox" checked> 主動遷徙</label><label><input id="hazards" type="checkbox" checked> 隨機災害</label></div><label><input id="brain" type="checkbox"> 神經控制器（實驗性）</label><button class="primary">開始演化</button></form>',
  );
  const crowded = () => input("size").value === "crowd";
  input("size").onchange = () => {
    // Food chains collapse at this size, and neural control is too slow for it.
    input("model").disabled = crowded();
    input("brain").disabled = crowded();
    if (crowded()) {
      input("model").value = "classic";
      input("model").dispatchEvent(new Event("change"));
      input("brain").checked = false;
      input("brain").disabled = true;
    }
    input("count").max = String(crowded() ? CROWD.start : 500);
    input("count").value = crowded() ? "1000" : "120";
  };
  input("model").onchange = () => {
    const seasonal = input("model").value === "seasonal";
    get("seasonOptions").hidden = !seasonal;
    input("brain").disabled = seasonal;
    input("habitat").disabled = seasonal;
    if (seasonal) {
      input("brain").checked = false;
      input("habitat").value = "grass";
    }
    input("count").min = input("model").value !== "classic" ? "2" : "1";
  };
  get("setup").onsubmit = (e) => {
    e.preventDefault();
    reset({
      ...defaults,
      seed: input("number").valueAsNumber,
      count: input("count").valueAsNumber,
      mutation: input("mutation").valueAsNumber / 100,
      habitat: input("habitat").value as Config["habitat"],
      clone: input("clone").checked,
      brain: input("brain").checked,
      ...(crowded() ? { crowd: true } : {}),
      ...(input("model").value === "seasonal"
        ? {
            ecology: true,
            seasonal: true,
            corridor: input("connected").checked,
            migrate: input("moving").checked,
            disasters: input("hazards").checked,
          }
        : input("model").value === "ecology"
          ? { ecology: true }
          : {}),
    });
  };
};
const welcomeKey = "evoworld-start-seen";
function showWelcome() {
  try {
    get("start-here").hidden = localStorage.getItem(welcomeKey) === "yes";
  } catch {
    get("start-here").hidden = false;
  }
}
const describe = ({ log, savedAt }: AutoSave) =>
  "種子 " +
  log.config.seed +
  " · 第 " +
  (log.tick / DAY).toFixed(1) +
  " 天" +
  (savedAt
    ? " · " +
      new Date(savedAt).toLocaleString("zh-TW", {
        month: "numeric",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })
    : "");
function resume(record: AutoSave) {
  resuming = record;
  send("load", { log: record.log });
  get("resume-here").hidden = true;
}
autoSaves()
  .catch((): AutoSave[] => [])
  .then(([latest]) => {
    if (!latest) return showWelcome();
    get("resume-text").textContent = describe(latest);
    get("resume-here").hidden = false;
    get("resume-yes").onclick = () => resume(latest);
    get("resume-no").onclick = () => {
      get("resume-here").hidden = true;
      showWelcome();
      tip("上次的進度仍保留在歷史。");
    };
  });
function dismissWelcome() {
  get("start-here").hidden = true;
  try {
    localStorage.setItem(welcomeKey, "yes");
  } catch {
    /* Current page can continue. */
  }
}
get("dismiss-start").onclick = dismissWelcome;
// Anyone already using the island no longer needs the introduction.
stage.addEventListener("click", (e) => {
  const used = (e.target as Element).closest("button, canvas, input, select");
  if (used && !get("start-here").hidden && !used.closest(".start-here"))
    dismissWelcome();
});
get("pick-world").onclick = () => {
  dismissWelcome();
  get("new").click();
};
get("pick-tour").onclick = () => {
  dismissWelcome();
  get("tour").click();
};
get("help").onclick = () =>
  modal(
    "<h2>觀察你的第一座島</h2><p>點擊生物查看能量，白圈是感知範圍。金色小果實提供 18 能量。拖曳移動，滾輪縮放。手機用雙指縮放，放大後單指可移動地圖。</p><p>分岔時若 A 島正常降雨，B 島改為乾旱。若 A 島已乾旱或停止再生，B 島恢復正常。點一座島切換觀察，補食與枯萎工具可改變局部資源。</p><p>時間軸可回到過去，原進度保留在歷史。切到其他分頁會暫停，回來後接著播放。離開網頁前請下載存檔。</p><p>生存挑戰可選難度，每十天展開回顧。觀察板能跟隨存活子代。勾選晝夜效果可看海浪與季節色彩，開啟熱力圖時會隱藏天氣。</p><p>空白鍵 暫停／播放　. 單步　F 跟隨　← → 選擇生物</p>",
  );
get("save").onclick = () => send("save");
get("load").onclick = () => input("file").click();
input("file").onchange = async () => {
  try {
    const f = input("file").files?.[0];
    if (!f) return;
    if (f.size > 2000000) throw Error();
    const log: Log = JSON.parse(await f.text());
    send("load", { log });
    focus(0);
    fit();
  } catch {
    tip("請選擇 2 MB 內的 EvoWorld JSON 存檔");
  } finally {
    input("file").value = "";
  }
};
get("events").onclick = () => send("events");
get("csv").onclick = () => {
  const rows = state.worlds.flatMap((w, i) =>
    w.history.map((r) =>
      [
        i ? "B" : "A",
        r.day,
        r.count,
        r.births,
        r.deaths,
        r.food,
        r.count ? r.sight : "",
        r.count ? r.speed : "",
      ].join(","),
    ),
  );
  download(
    ["島嶼,日,存活,出生,死亡,食物,平均感知,平均速度", ...rows].join("\n"),
    "islands.csv",
  );
};
get("history").onclick = async () => {
  const previous = await autoSaves().catch((): AutoSave[] => []);
  modal(
    "<h2>歷史分支</h2><p>保留本次開啟期間最近 12 次回溯或重開前的進度。</p>" +
      (state.archives
        .map(
          (tick, i) =>
            '<button data-archive="' +
            i +
            '">分支 ' +
            (i + 1) +
            " · 第 " +
            (tick / DAY).toFixed(1) +
            " 天</button>",
        )
        .join("") || "<p>拖曳時間軸，建立第一個分支。</p>"),
  );
  buttons("[data-archive]").forEach(
    (b) =>
      (b.onclick = () => {
        send("branch", { index: Number(b.dataset.archive) });
        focus(0);
        fit();
        dialog.close();
      }),
  );
  const earlier = previous.filter((r) => r.key !== run);
  if (earlier.length) {
    const title = document.createElement("h3");
    title.textContent = "先前的自動存檔";
    get("modal").append(title);
    for (const record of earlier) {
      const restore = document.createElement("button");
      restore.dataset.auto = record.key;
      restore.textContent = describe(record);
      restore.onclick = () => {
        resume(record);
        dialog.close();
      };
      get("modal").append(restore);
    }
  }
  await showSlots(
    get("modal"),
    (slot, seen) => {
      seenSlot = seen;
      // Reopening the list before the worker reply can show an empty slot.
      get("history").setAttribute("disabled", "");
      tip("正在儲存…");
      send("save", { slot });
      dialog.close();
    },
    (log) => {
      send("load", { log });
      dialog.close();
    },
  );
};
input("scrub").oninput = () => {
  scrubbing = true;
  send("speed", { value: 0 });
  get("day").textContent =
    "回到 " + (Number(input("scrub").value) / DAY).toFixed(1) + " 天";
};
input("scrub").onchange = () => {
  scrubbing = false;
  send("seek", { tick: input("scrub").valueAsNumber });
  focus(0);
};
// A button clicked with the pointer keeps focus, but Space should still pause.
// Buttons reached with the keyboard keep their own Space.
let clicked: Element | null = null,
  spaceHandled = false;
document.addEventListener(
  "pointerdown",
  (e) => (clicked = (e.target as Element).closest("button")),
  true,
);
document.addEventListener("focusin", (e) => {
  if (e.target !== clicked) clicked = null;
});
// Firefox activates the focused button on key release.
document.addEventListener("keyup", (e) => {
  if (e.code === "Space" && spaceHandled) e.preventDefault();
  spaceHandled = false;
});
document.onkeydown = (e) => {
  if (
    dialog.open ||
    e.altKey ||
    e.metaKey ||
    e.ctrlKey ||
    e.isComposing ||
    !state ||
    e.target instanceof HTMLInputElement ||
    e.target instanceof HTMLSelectElement
  )
    return;
  if (
    e.code === "Space" &&
    (!(e.target instanceof HTMLButtonElement) || e.target === clicked)
  ) {
    e.preventDefault();
    if (!e.repeat) get("play").click();
    spaceHandled = true;
  }
  if (e.key === ".") get("step").click();
  if (e.key.toLowerCase() === "f") get("track")?.click();
  if (e.key === "Escape") buttons("[data-tool]")[0].click();
  if (["ArrowLeft", "ArrowRight"].includes(e.key) && world().animals.length) {
    const list = world().animals;
    focus(
      list[
        (list.findIndex((a) => a.id === selected) +
          (e.key === "ArrowLeft" ? -1 : 1) +
          list.length) %
          list.length
      ].id,
    );
    render();
  }
};
let speedBefore = 0;
document.onvisibilitychange = () => {
  if (document.hidden) {
    speedBefore = state?.speed ?? 0;
    send("speed", { value: 0 });
    if (storageEnabled && state?.tick) send("auto");
  } else if (speedBefore && !dialog.open) {
    send("speed", { value: speedBefore });
    tip("離開時已暫停，現在接著播放。");
    speedBefore = 0;
  }
};
window.onresize = () => {
  lastChart = -1000;
  render();
};
get("switch").onclick = () => {
  choose(1 - side);
  render();
};
get("stop").onclick = () =>
  send("edit", { side, kind: "rain", value: world().rain === 0 ? 1 : 0 });
get("tour").onclick = () => {
  tour = "start";
  waiting = true;
  send("tour");
};
function updateTour() {
  const g = get("guide");
  g.hidden = !tour;
  if (!tour || waiting) return;
  let msg = "",
    label = "",
    action = () => {};
  if (tour === "start") {
    msg =
      "1 / 3　種子 2048，第 20 天。選取任一生物，或跟隨目前選取的 #" +
      selected +
      "。";
    label = "跟隨個體";
    action = () => {
      following = true;
      view.z = 2.5;
      tour = "follow";
      render();
    };
  } else if (state.worlds.length === 1) {
    msg =
      "2 / 3　白圈是感知範圍。食物再生機率 A 島 " +
      chance(world().rain) +
      "，B 島 " +
      chance(forkRain(world().rain)) +
      "。";
    label = "建立降雨對照";
    action = () => get("fork").click();
  } else if (state.tick < 100 * DAY) {
    msg = "3 / 3　可用 16× 觀察變化，或直接模擬至第 100 天。";
    label = "算到第 100 天";
    action = () => {
      send("finish");
      tip("正在逐步計算雙島…");
    };
  } else {
    const [a, b] = state.worlds.map((w) => w.animals.length);
    msg =
      "第 " +
      (state.tick / DAY).toFixed(1) +
      " 天 · A 島 " +
      a +
      " 隻，B 島 " +
      b +
      " 隻，差值 " +
      (b - a) +
      "。一次結果無法證明性狀受到選擇。";
    label = "回看第 20 天";
    action = () => {
      tour = "";
      send("seek", { tick: 20 * DAY });
    };
  }
  if (state.edits || (state.fork !== null && state.fork !== 20 * DAY))
    msg =
      "已偏離標準導覽（額外干預 " +
      state.edits +
      " 次），按導覽實驗可重跑。" +
      msg;
  if (g.dataset.msg === msg) return;
  g.dataset.msg = msg;
  g.textContent = msg;
  const next = document.createElement("button"),
    exit = document.createElement("button");
  next.className = "primary";
  next.textContent = label;
  next.onclick = action;
  exit.textContent = "結束導覽";
  exit.onclick = () => {
    tour = "";
    g.hidden = true;
  };
  g.append(next, exit);
}
get("records").onclick = () =>
  download(
    [
      "島,ID,親代,家族,代,出生步,死亡步,狀態,子代,速度,感知,門檻,探索",
      ...state.worlds.flatMap((_, i) =>
        all(i).map((a) =>
          [
            i ? "B" : "A",
            a.id,
            a.parent,
            a.family,
            a.generation,
            a.born,
            a.died,
            cause(a),
            a.children,
            a.speed,
            a.sight,
            a.threshold,
            a.turn,
          ].join(","),
        ),
      ),
    ].join("\n"),
    "family.csv",
  );
get("data").onclick = () =>
  modal(
    "<h2>族群與感知分布</h2>" +
      state.worlds
        .map(
          (w, i) =>
            "<h3>" +
            (i ? "B" : "A") +
            " 島</h3>" +
            summaryHtml(w, dead[i].since()) +
            "<p>" +
            Array.from(
              { length: 10 },
              (_, j) =>
                j +
                2 +
                "～" +
                (j + 3) +
                " 格 " +
                w.animals.filter(
                  (a) => Math.min(11, Math.floor(a.sight)) === j + 2,
                ).length +
                " 隻",
            ).join(" · ") +
            "</p><table><tr><th>天</th><th>存活</th><th>出生</th><th>死亡</th><th>食物</th></tr>" +
            w.history
              .map(
                (r) =>
                  "<tr>" +
                  [r.day, r.count, r.births, r.deaths, r.food]
                    .map((n) => "<td>" + n + "</td>")
                    .join("") +
                  "</tr>",
              )
              .join("") +
            "</table>",
        )
        .join(""),
  );
