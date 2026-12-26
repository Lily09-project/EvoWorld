export type Series = {
  name: string;
  color: string;
  values: number[];
};
// Labels are HTML and only the lines stretch, so text keeps its size on phones.
export function lineChart(
  root: HTMLElement,
  options: {
    label: string;
    series: Series[];
    max: number;
    ticks: number[];
    days: number;
    show: (value: number) => string;
  },
) {
  const { series, max, days, show } = options;
  const x = (day: number) => (100 * day) / days,
    y = (value: number) => 100 - (100 * value) / max;
  const key = (s: Series) => `<i style="background:var(${s.color})"></i>`;
  root.className = "line-chart";
  root.innerHTML = `<p class="lc-legend">${series.map((s) => `<span>${key(s)}${s.name}</span>`).join("")}</p>
 <div class="lc-plot" tabindex="0" role="group" aria-label="${options.label}，用左右鍵逐日查看">
 ${options.ticks.map((t) => `<span class="lc-grid" style="top:${y(t)}%"><b>${show(t)}</b></span>`).join("")}
 <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${series
   .map(
     (s) =>
       `<polyline style="stroke:var(${s.color})" points="${s.values.map((v, i) => x(i) + "," + y(v)).join(" ")}"/>`,
   )
   .join("")}</svg>
 <span class="lc-cross" hidden></span><div class="lc-tip" role="status" hidden></div></div>
 <p class="lc-days"><span>第 0 天</span><span>第 ${days / 2} 天</span><span>第 ${days} 天</span></p>`;
  const plot = root.querySelector<HTMLElement>(".lc-plot")!,
    cross = root.querySelector<HTMLElement>(".lc-cross")!,
    tip = root.querySelector<HTMLElement>(".lc-tip")!;
  let at = 0;
  function point(day: number) {
    at = Math.max(0, Math.min(days, day));
    cross.hidden = tip.hidden = false;
    cross.style.left = x(at) + "%";
    tip.innerHTML = `第 ${at} 天${series.map((s) => `<span>${key(s)}<b>${s.values[at] === undefined ? "已停止" : show(s.values[at])}</b> ${s.name}</span>`).join("")}`;
    tip.style.left = x(at) + "%";
    tip.style.transform = `translateX(-${x(at)}%)`;
  }
  const hide = () => (cross.hidden = tip.hidden = true);
  plot.onpointermove = plot.onpointerdown = (e) => {
    const box = plot.getBoundingClientRect();
    point(Math.round(((e.clientX - box.left) / box.width) * days));
  };
  plot.onpointerleave = hide;
  plot.onblur = hide;
  plot.onfocus = () => point(at);
  plot.onkeydown = (e) => {
    const move = { ArrowLeft: -1, ArrowRight: 1, Home: -days, End: days }[
      e.key
    ];
    if (move === undefined) return;
    e.preventDefault();
    point(at + move);
  };
}
