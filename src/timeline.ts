import { DAY } from "./engine.ts";
import type { Frame, Log } from "./session.ts";

export type Timeline = Pick<Log, "fork" | "commands">;
const names: Record<Log["commands"][number]["kind"], string> = {
  feed: "補食",
  clear: "清除食物",
  rain: "調整雨量",
  corridor: "調整陸橋",
  drought: "調整乾旱",
  fire: "野火",
};

export function showTimeline(
  box: HTMLElement,
  worlds: Frame[],
  tick: number,
  timeline: Timeline,
  side: number,
  rewind: (step: number) => void,
) {
  box.innerHTML = `<h2 id="timeline-heading">歷史時間軸</h2>
    <p>目前第 ${(tick / DAY).toFixed(1)} 天，第 ${tick} 步。回溯後會暫停，可繼續播放或分岔。原進度可從「歷史」切回。</p>
    <form class="timeline-seek">
      <label>回溯步數 <input type="number" min="0" max="${Math.max(0, tick - 1)}" step="1" value="${Math.max(0, tick - DAY)}" required></label>
      <button type="submit" ${tick ? "" : "disabled"}>確認回溯</button>
    </form>
    <label>觀察島嶼 <select aria-label="時間軸島嶼">${worlds.map((_, i) => `<option value="${i}">${"AB"[i]} 島</option>`).join("")}</select></label>
    <div class="timeline-content"></div>`;
  const form = box.querySelector("form")!;
  const step = form.querySelector("input")!;
  const select = box.querySelector("select")!;
  const content = box.querySelector<HTMLElement>(".timeline-content")!;
  select.value = String(side);
  form.onsubmit = (event) => {
    event.preventDefault();
    const at = step.valueAsNumber;
    if (Number.isSafeInteger(at) && at >= 0 && at < tick) rewind(at);
  };
  function render() {
    const i = Number(select.value);
    const world = worlds[i];
    const markers = timeline.commands
      .filter((c) => c.side === i)
      .map((c) => ({ step: c.tick, label: names[c.kind] }));
    if (timeline.fork !== null)
      markers.unshift({ step: timeline.fork, label: "世界分岔" });
    const days = world.history.slice(-14).reverse();
    content.innerHTML = `<h3>每日族群（最近 14 筆）</h3>
      ${
        days.length
          ? `<div class="timeline-table"><table>
        <thead><tr><th scope="col">天</th><th scope="col">族群</th><th scope="col">出生</th><th scope="col">死亡</th></tr></thead>
        <tbody>${days.map((d) => `<tr><th scope="row">${d.day}</th><td>${d.count}</td><td>${d.births}</td><td>${d.deaths}</td></tr>`).join("")}</tbody>
      </table></div>`
          : "<p>模擬滿一天後會出現每日統計。</p>"
      }
      <h3>最近干預與分岔</h3>
      ${
        markers.length
          ? `<ul>${markers
              .sort((a, b) => b.step - a.step)
              .map(
                (m) =>
                  `<li>${m.label} · 第 ${m.step} 步 ${m.step < tick ? `<button type="button" data-step="${m.step}" aria-label="選擇第 ${m.step} 步">選擇</button>` : ""}</li>`,
              )
              .join("")}</ul>`
          : "<p>尚無干預紀錄。</p>"
      }
      <h3>最近生態事件</h3>`;
    const events = document.createElement("ul");
    for (const event of world.events.slice(0, 12)) {
      const li = document.createElement("li");
      li.textContent = event;
      events.append(li);
    }
    if (!events.childElementCount) {
      const li = document.createElement("li");
      li.textContent = "尚無生態事件。";
      events.append(li);
    }
    content.append(events);
    for (const button of content.querySelectorAll<HTMLButtonElement>(
      "[data-step]",
    )) {
      button.onclick = () => {
        step.value = button.dataset.step!;
        step.focus();
      };
    }
  }
  select.onchange = render;
  render();
}
