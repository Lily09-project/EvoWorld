import {
  ancestralPath,
  type Account,
  type Member,
  type Tree,
} from "./pedigree.ts";
import "./lineage.css";
let serial = 0;
const label = (a: Pick<Member, "species">) =>
  a.species === "hunter" ? "◆ 獵手" : a.species ? "● 草食者" : "● 經典";
const status = (a: Member) =>
  !a.died ? "存活" : a.captured ? "遭捕食" : a.energy <= 0 ? "耗盡" : "壽終";
const fmt = (n: number) => n.toFixed(4);
const btn = (key: string, text: string, extra = "") =>
  `<button data-key="${key}" ${extra}>${text}</button>`;
function statement(t: Account) {
  const items = [
    ["出生", t.initial],
    ["攝食", t.food],
    ["捕食", t.hunt],
    ["基礎", -t.basal],
    ["移動", -t.move],
    ["感知", -t.vision],
    ["逃跑", -t.escape],
    ["繁殖", -t.birth],
    ["被捕食", -t.loss],
    ["末值", t.final],
  ] as const;
  const route = t.route.length
    ? `<details open><summary>移動軌跡 · ${t.route.length} 筆</summary><svg viewBox="0 0 160 100" role="img" aria-label="每 20 步取樣，圓點為起點" style="width:100%;background:#e7f2db;border-radius:10px"><rect x="77" width="6" height="100" fill="#85b5c4"/><rect x="77" y="46" width="6" height="8" fill="#e8c48a"/><polyline points="${t.route.map((p) => p.x + "," + p.y).join(" ")}" stroke="#124b41" stroke-width=".85" fill="none"/><circle cx="${t.route[0].x}" cy="${t.route[0].y}" r="2" fill="#c75427"/></svg>每 20 步取樣 · 圓點為起點，河道與橋位為示意。</details>`
    : "";
  return `${route}<p>重播第 ${t.start}～${t.end} 步 · ${Math.abs(t.error) < 1e-6 ? "核對相符" : "收支異常"}（誤差 ${t.error.toExponential(1)}）</p><table>${items.map(([k, v]) => `<tr><th>${k}</th><td>${fmt(v)}</td></tr>`).join("")}</table>${t.residual ? `死亡後土壤與散熱各 ${fmt(t.residual)}，未重複扣除。` : ""}`;
}
export function lineage(
  host: HTMLElement,
  side: number,
  id: number,
  fork: number | null,
  send: (type: string, data?: object) => void,
  follow: (side: number, id: number) => void,
  probe?: (side: number, id: number) => void,
) {
  const original = { side, id };
  let species = "",
    gen = 0,
    page = 0,
    zoom = 1,
    list = matchMedia("(max-width:700px)").matches,
    request = 0;
  const open = new Set<number>();
  const root = document.createElement("section");
  root.className = "kin";
  host.replaceChildren(root);
  const dialog = host.closest("dialog")!;
  let tree: Tree;
  const query = () => {
    request = ++serial;
    send("tree", { side, id, request });
  };
  const select = (next: number) => {
    gen = 0;
    page = 0;
    id = next;
    query();
  };
  function render(center = false) {
    const { members, selected: a, parent, roster, tick } = tree;
    const path = ancestralPath(members, a.id);
    const ancestors = new Set(path.map((m) => m.id));

    const shared = path.findLast((m) => fork !== null && m.born <= fork);
    const children = new Map<number, Member[]>();
    for (const m of members) {
      if (!children.has(m.parent)) children.set(m.parent, []);
      children.get(m.parent)!.push(m);
    }
    const countChildren = (id: number) => children.get(id)?.length ?? 0;
    const leader = members.reduce(
      (best, m) => (countChildren(m.id) > countChildren(best.id) ? m : best),
      members[0],
    );
    if (center) path.forEach((m) => open.add(m.id));
    const rows: Member[] = [];
    const todo = [members[0]];
    while (todo.length) {
      const m = todo.pop()!;
      rows.push(m);
      if (open.has(m.id))
        todo.push(...(children.get(m.id) ?? []).slice().reverse());
    }
    const shown = gen ? members.filter((m) => m.generation === gen) : rows;
    if (center)
      page = Math.max(0, Math.floor(shown.findIndex((m) => m.id === id) / 30));
    page = Math.min(page, Math.max(0, Math.ceil(shown.length / 30) - 1));
    const options = roster.filter(
      (f) => !species || (f.species ?? "classic") === species,
    );
    const traitRows = (["speed", "sight", "turn", "threshold"] as const)
      .map(
        (k, i) =>
          `<tr><th>${["速度", "感知", "轉向", "繁殖門檻"][i]}</th><td>${fmt(a[k])}</td><td>${parent ? fmt(a[k] - parent[k]) : "—"}</td></tr>`,
      )
      .join("");
    root.innerHTML = `<h2>${side ? "B" : "A"} 島家族樹 · 第 ${tick} 步</h2>
 <div class="kin-tools"><select aria-label="物種" id="kinSpecies"><option value="">全部物種</option>${Array.from(
   new Set(roster.map((f) => f.species)),
 )
   .map(
     (s) =>
       `<option value="${s ?? "classic"}" ${species === (s ?? "classic") ? "selected" : ""}>${label({ species: s })}</option>`,
   )
   .join("")}</select>
 <select aria-label="家族" id="kinFamily">${options.map((f) => `<option value="${f.id}" ${a.family === f.id ? "selected" : ""}>#${f.id} · ${f.alive ? f.alive + " / " + f.total + " 存活" : "已滅絕 · " + f.total + " 隻"}</option>`).join("")}</select>
 <select aria-label="世代" id="kinGen"><option value="0">全部世代</option>${Array.from(
   new Set(members.map((m) => m.generation)),
 )
   .sort((x, y) => x - y)
   .map(
     (g) =>
       `<option value="${g}" ${gen === g ? "selected" : ""}>第 ${g} 代</option>`,
   )
   .join("")}</select>
 ${btn("home", "返回原選取")}${shared ? btn("switch", `到 ${side ? "A" : "B"} 島 · 共同祖先 #${shared.id}`) : ""}</div>
 <div class="kin-leader">最多子代 ${btn("id" + leader.id, "#" + leader.id + " · " + countChildren(leader.id) + " 隻")}</div><div class="kin-path">祖先路徑 ${path.map((m) => btn("id" + m.id, "#" + m.id)).join(" → ")}</div>
 <div class="kin-body"><div class="kin-left"><div class="kin-tools">${btn("view", list ? "圖形" : "清單")}${btn("center", "置中")}${btn("minus", "−", 'aria-label="縮小樹"')}${Math.round(zoom * 100)}%${btn("plus", "＋", 'aria-label="放大樹"')}</div>
 <div class="kin-nodes ${list ? "simple" : ""}" style="font-size:${zoom}rem">${shown
   .slice(page * 30, page * 30 + 30)
   .map(
     (
       m,
     ) => `<div class="kin-node ${ancestors.has(m.id) ? "ancestor" : ""}" style="margin-left:${Math.min(list ? 4 : 12, m.generation - 1) * (list ? 0.55 : 1.45)}em">
 ${children.has(m.id) && !gen ? btn("open" + m.id, open.has(m.id) ? "−" : "＋", `aria-label="分支 #${m.id}" aria-expanded="${open.has(m.id)}"`) : "<span>└</span>"}
 ${btn("id" + m.id, `G${m.generation}　#${m.id} · ${label(m)} · ${status(m)}`, `class="leaf ${m.died ? "gone" : ""}" aria-pressed="${m.id === id}"`)}</div>`,
   )
   .join("")}</div>
 <div class="kin-tools">${btn("prev", "上一頁", page ? "" : "disabled")}${page + 1} / ${Math.ceil(shown.length / 30)} · ${shown.length} 筆${btn("next", "下一頁", (page + 1) * 30 >= shown.length ? "disabled" : "")}</div></div>
 <div class="kin-card"><h3>#${id} · ${label(a)} · ${status(a)}</h3>
 第 ${a.generation} 代 · ${a.children} 隻子代<p>出生 ${a.born} 步 → ${a.died ? "死亡" : "現在"} ${a.died ?? tick} 步<br>位置 (${a.x.toFixed(1)}, ${a.y.toFixed(1)}) · 移速 ${a.v.toFixed(2)}<br>能量 ${fmt(a.energy)}</p>
 <table><thead><tr><th>性狀</th><th>遺傳值</th><th>與親代差</th></tr></thead><tbody>${traitRows}</tbody></table>
 <div class="kin-tools">${!a.died ? btn("follow", "島上跟隨") : ""}${btn("energy", "能量收支")}${probe ? btn("probe", "感知與決策") : ""}</div><div id="statement" role="status"></div></div></div>`;
    const active = root.querySelector<HTMLElement>(
      '.leaf[aria-pressed="true"]',
    );
    if (center && active) {
      const box = active.closest(".kin-nodes")!;
      box.scrollTop = active.offsetTop - box.clientHeight / 2;
      box.scrollLeft = active.offsetLeft - box.clientWidth / 3;
      active.focus({ preventScroll: true });
    }
  }
  root.onchange = (e) => {
    const el = e.target as HTMLSelectElement;
    if (el.id === "kinGen") {
      gen = Number(el.value);
      page = 0;
      render();
      return;
    }
    if (el.id === "kinSpecies") {
      species = el.value;
      select(
        tree.roster.find(
          (f) => !species || (f.species ?? "classic") === species,
        )!.id,
      );
    }
    if (el.id === "kinFamily") select(Number(el.value));
  };
  root.onkeydown = (e) => {
    if (!(e.target instanceof HTMLButtonElement) || !e.target.matches(".leaf"))
      return;
    const buttons = Array.from(
      root.querySelectorAll<HTMLButtonElement>(".leaf"),
    );
    const i = buttons.indexOf(e.target);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      buttons[i + (e.key === "ArrowDown" ? 1 : -1)]?.focus();
    }
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const toggle =
        e.target.parentElement!.querySelector<HTMLButtonElement>(
          "[aria-expanded]",
        );
      if (toggle && toggle.ariaExpanded !== String(e.key === "ArrowRight"))
        toggle.click();
    }
  };
  root.onclick = (e) => {
    const k = (e.target as HTMLElement).closest("button")?.dataset.key;
    if (!k) return;
    if (k.startsWith("id")) return select(+k.slice(2));
    if (k === "home") {
      side = original.side;
      species = "";
      return select(original.id);
    }
    if (k === "switch") {
      side = 1 - side;
      return select(
        ancestralPath(tree.members, id).findLast((m) => m.born <= fork!)!.id,
      );
    }
    if (k === "probe") {
      send("cancel");
      probe?.(side, id);
      return;
    }
    if (k === "follow") {
      dialog.close();
      follow(side, id);
      return;
    }
    if (k === "energy") {
      request = ++serial;
      root.querySelector("#statement")!.innerHTML =
        btn("cancel", "取消重播") + " <span>準備重播</span>";
      send("ledger", { side, id, request });
      return;
    }
    if (k === "cancel") {
      request = ++serial;
      send("cancel");
    }
    if (k === "view") list = !list;
    if (k === "minus") zoom = Math.max(0.8, zoom - 0.1);
    if (k === "plus") zoom = Math.min(1.5, zoom + 0.1);
    if (k === "prev") page--;
    if (k === "next") page++;
    if (k.startsWith("open")) {
      const n = +k.slice(4);
      if (open.has(n)) open.delete(n);
      else open.add(n);
    }
    render(k === "center");
    if (k.startsWith("open"))
      root
        .querySelector<HTMLElement>(
          '.kin-node [data-key="id' + k.slice(4) + '"]',
        )
        ?.focus();
    else root.querySelector<HTMLElement>('[data-key="' + k + '"]')?.focus();
  };
  dialog.addEventListener(
    "close",
    () => {
      request = ++serial;
      send("cancel");
      root.remove();
    },
    { once: true },
  );
  query();
  return (data: {
    request: number;
    tree?: Tree;
    balance?: Account;
    percent?: number;
  }) => {
    if (data.request !== request || !dialog.open) return;
    if (data.tree) {
      tree = data.tree;
      open.clear();
      render(true);
      return;
    }
    const out = root.querySelector("#statement");
    if (!out) return;
    if (data.percent !== undefined) {
      const text = out.querySelector("span");
      if (text) text.textContent = data.percent + "%";
      return;
    }
    out.innerHTML = data.balance
      ? statement(data.balance)
      : "無法完整重播，請參閱出生至末步的紀錄。";
  };
}
