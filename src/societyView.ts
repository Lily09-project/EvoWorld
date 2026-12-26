import { comparePanel } from "./societyCompare.ts";
import { pairPanel } from "./societyPair.ts";
import "./society.css";

export function society(
  root: HTMLElement,
  download: (data: string, name: string) => void,
) {
  root.innerHTML = `<section class="society">
 <h2>群體實驗</h2>
 <div class="tabs so-tabs"><button type="button" data-view="compare">策略比較</button><button type="button" data-view="pair">單場配對</button></div>
 <div id="soCompare"></div><div id="soPair" hidden></div></section>`;
  const panels = {
    compare: root.querySelector<HTMLElement>("#soCompare")!,
    pair: root.querySelector<HTMLElement>("#soPair")!,
  };
  const buttons = root.querySelectorAll<HTMLButtonElement>("[data-view]");
  function view(name: string) {
    for (const b of buttons) {
      b.classList.toggle("on", b.dataset.view === name);
      b.setAttribute("aria-pressed", String(b.dataset.view === name));
    }
    panels.compare.hidden = name !== "compare";
    panels.pair.hidden = name !== "pair";
  }
  const pair = pairPanel(panels.pair, download);
  const dispose = comparePanel(panels.compare, download, (trial) => {
    view("pair");
    pair.show(trial);
    root.querySelector("#societyStatus")!.scrollIntoView({ block: "center" });
  });
  for (const b of buttons) b.onclick = () => view(b.dataset.view!);
  view("compare");
  return () => {
    dispose();
    pair.dispose();
  };
}
