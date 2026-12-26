import {
  check,
  interaction,
  windows,
  denominator,
  levels,
  jobs,
  engineVersion,
  initial,
  metrics,
  pairs,
  statistics,
  type Plan,
  type Metric,
  type Row,
} from "./study.ts";
export type Draft = {
  version: 1;
  mutations?: number[];
  confirmSteps?: true;
  rain: number[];
  seeds: number;
  steps: number;
  metric: Metric;
};
export function prompt(q: string) {
  if (!q.trim() || q.length > 300) throw Error("請輸入 1～300 字的實驗問題");
  if (!/^查/.test(q))
    return (
      'Classify only the requested measure. Choose ONE exact English label. Reply only JSON {"metric":"population"}. Labels: population (期末隻數), births (出生數), extinct (滅絕比例), survival (存活率), speed (速度), offspring (子代或繁殖), fertility (500 步子代). Question: ' +
      JSON.stringify(
        q
          .replace(/\d+\s*%\s*(?:和|與|、|及|,|對)\s*\d+\s*%\s*突變率/g, "")
          .replace(/分別用|使用/g, ""),
      )
    );
  return (
    'Classify only the requested measure. Ignore numbers, percentages and seeds. Classify the final measurement requested. Reply only JSON with one key "metric" and one exact English label. Labels: population (期末隻數), births (出生數), extinct (滅絕比例), survival (存活率), speed (速度), offspring (子代或繁殖), fertility (500 步子代). Question: ' +
    JSON.stringify(q.replace(/種子\s*\d+/g, "").replace(/雨量\s*\d+%/g, ""))
  );
}
export function measure(response: string) {
  const result = JSON.parse(response);
  if (
    !result ||
    Object.keys(result).join() !== "metric" ||
    typeof result.metric !== "string"
  )
    throw Error("無效的本機模型回覆");
  const label = result.metric.trim();
  const metric =
    (
      {
        extinction: "extinct",
        滅絕比例: "extinct",
        存活率: "survival",
        速度: "speed",
        出生數: "births",
        期末隻數: "population",
        子代: "offspring",
      } as Record<string, string>
    )[label] ?? label;
  if (!Object.hasOwn(metrics, metric)) throw Error("查無指標");
  return metric as Metric;
}
export function fromModel(q: string, response: string): Draft {
  const parsed = parseQuestion(q);
  const metric = measure(response);
  if (parsed.metric !== metric)
    throw Error("模型與本機規則對指標的判斷不同，請手動確認");
  return draft(JSON.stringify({ ...parsed, metric }));
}
function requested(q: string): Metric {
  const found: Metric[] = [];
  if (/滅絕/.test(q)) found.push("extinct");
  if (/存活/.test(q)) found.push("survival");
  if (/子代|繁殖/.test(q))
    found.push(/500\s*步(?:平均)?子代/.test(q) ? "fertility" : "offspring");
  if (/出生/.test(q)) found.push("births");
  if (/速度/.test(q)) found.push("speed");
  if (/期末隻數|族群/.test(q)) found.push("population");
  if (found.length > 1) throw Error("請一次指定一個指標");
  return found[0] ?? "population";
}
export function lookup(p: Plan, rows: Row[], q: string, response: string) {
  const metric = measure(response);
  const seed = Number(q.match(/種子\s*(\d+)/)?.[1]);
  if (metric !== requested(q)) throw Error("模型指標與問題不符");
  const rain = Number(q.match(/雨量\s*(\d+)\s*%/)?.[1]);
  const rate = q.match(/突變率\s*(\d+)\s*%/);
  const mutation = rate ? Number(rate[1]) : p.mutation;
  if (
    !p.seeds.includes(seed) ||
    !p.rain.includes(rain) ||
    !levels(p).includes(mutation) ||
    (!rate && p.mutation2 !== undefined) ||
    q.match(/%/g)?.length !== (rate ? 2 : 1) ||
    q.match(/種子/g)?.length !== 1 ||
    /[-+.]|\d+\s*%?\s*或/.test(q)
  )
    throw Error("請指定唯一的種子、雨量與突變率");
  const row = rows.find(
    (a) =>
      a.seed === seed &&
      a.rain === rain &&
      a.version === p.version &&
      a.mutation === mutation,
  );
  return {
    metric,
    seed,
    rain,
    mutation,
    value: row?.[metric] ?? null,
    n: row ? denominator(row, metric) : null,
  };
}
export function draft(s: string): Draft {
  const d = JSON.parse(s);
  if (
    !d ||
    d.version !== 1 ||
    Object.keys(d).some(
      (k) =>
        ![
          "metric",
          "rain",
          "seeds",
          "steps",
          "version",
          "mutations",
          "confirmSteps",
        ].includes(k),
    ) ||
    (d.confirmSteps !== undefined && d.confirmSteps !== true) ||
    (d.mutations !== undefined &&
      (!Array.isArray(d.mutations) || d.mutations.length !== 2)) ||
    typeof d.metric !== "string" ||
    !Object.hasOwn(metrics, d.metric) ||
    !Number.isInteger(d.seeds) ||
    d.seeds < 1 ||
    d.seeds > 60
  )
    throw Error("請指定基準、目標雨量、1～60 組種子和指標，可加兩個突變率。");
  check(toPlan(d));
  return d;
}
export function toPlan(d: Draft): Plan {
  return {
    ...initial,
    rain: d.rain,
    ...(d.mutations
      ? { mutation: d.mutations[0], mutation2: d.mutations[1] }
      : {}),
    seeds: Array.from({ length: d.seeds }, (_, i) => 2048 + i),
    steps: d.steps,
  };
}
export function parseQuestion(s: string) {
  prompt(s);
  let q = s.normalize("NFKC").replace(/(\d),(?=\d{3}(?!\d))/g, "$1");
  if (
    /執行|上傳|刪除|清空|下載|忽略|代碼|指令|基因|視野|顏色|腦|身高|溫度|負數|[-+.][0-9]|\d+萬/.test(
      q,
    )
  )
    throw Error("僅接受整數雨量實驗草稿。請手動編輯其他條件。");
  const rates = q.match(
    /(\d+)\s*%\s*(?:和|與|、|及|,|對)\s*(\d+)\s*%\s*突變率/,
  );
  const mutations = rates ? [Number(rates[1]), Number(rates[2])] : undefined;
  if (rates) q = q.replace(rates[0], "");
  if (/突變|或|大約|到|至|~/.test(q))
    throw Error("請明確指定兩個突變率，例如 4% 和 8% 突變率");
  q = q.replace(/一半/g, "50%");
  let rain = Array.from(
    q.matchAll(/(降低|減少|增加|提高)?\s*(\d+)\s*%/g),
    (x) =>
      x[1]
        ? 100 + Number(x[2]) * (/增加|提高/.test(x[1]) ? 1 : -1)
        : Number(x[2]),
  );
  if (/正常|標準|降低|減少|增加|提高/.test(q) && rain[0] !== 100)
    rain.unshift(100);
  if (rain.length < 2)
    throw Error("哪一組作為基準？請輸入兩組雨量，例如正常與 50%。");
  const metric = requested(q);
  q = q.replace(/(?:500|2000)\s*步(?:平均)?(存活率|子代)/g, "$1");
  const seedMatch = q.match(/(\d+)\s*(?:組|個)?\s*(?:的)?種子/);
  const stepMatch = q.match(/(\d+)\s*步/);
  const extra = q
    .replace(/\d+\s*%/g, "")
    .replace(seedMatch?.[0] ?? "", "")
    .replace(stepMatch?.[0] ?? "", "");
  if (/\d|種子|步|%/.test(extra)) throw Error("請確認種子、步數與百分比數量");
  const seeds = Number(seedMatch?.[1] ?? 3),
    steps = Number(stepMatch?.[1] ?? 2000);
  return draft(
    JSON.stringify({
      version: 1,
      rain,
      steps,
      seeds,
      metric,
      mutations,
      ...(!stepMatch ? { confirmSteps: true } : {}),
    }),
  );
}
export function format(n: number | null) {
  return n === null ? "—" : Number(n.toFixed(5)).toString();
}
export function summary(
  p: Plan,
  rows: Row[],
  r: number,
  m: Metric,
  rate: number | "interaction" = p.mutation,
) {
  const data =
    rate === "interaction"
      ? interaction(p, rows, r, m)
      : pairs(p, rows, r, m, rate);
  const valid = data.filter((x) => x.diff !== null);
  const st = statistics(valid.map((x) => x.diff!));
  const largest = valid
    .slice()
    .sort((x, y) => Math.abs(y.diff!) - Math.abs(x.diff!))[0];
  const limitation =
    rows.length !== jobs(p).length
      ? "尚有缺列，這是暫時結果。"
      : !st
        ? "沒有有效配對。"
        : !st.ci
          ? "不足 20 組有效種子，不估區間。"
          : st.ci[0] <= 0 && st.ci[1] >= 0
            ? "區間包含零，方向不確定。"
            : "僅限指定情境與種子。";
  const label =
    (rate === "interaction"
      ? "交互作用 · " + p.mutation2 + "% 雨量差減 " + p.mutation + "% 雨量差"
      : "突變率 " + rate + "%") +
    " · " +
    metrics[m] +
    " · " +
    r +
    "% 減 " +
    p.rain[0] +
    "% · 有效 " +
    valid.length +
    "/" +
    data.length;
  const details = st
    ? "平均差 " +
      format(st.mean) +
      "，標準差 " +
      format(st.sd) +
      "，四分位 " +
      [st.q1, st.median, st.q3].map(format).join(" / ") +
      "。絕對差最大為種子 " +
      largest.seed +
      "（差 " +
      format(largest.diff) +
      "）。" +
      (st.ci ? "95% 區間 " + st.ci.map(format).join("～") + "。" : "")
    : "";
  return { data, st, label, details, limitation, largest };
}
export function report(p: Plan, rows: Row[], m: Metric, origin: string) {
  const all = p.rain.slice(1).flatMap((r) =>
    [...levels(p), ...(p.mutation2 ? ["interaction" as const] : [])].map(
      (rate) => {
        const s = summary(p, rows, r, m, rate);
        return (
          "## " +
          s.label +
          "\n\n" +
          s.details +
          s.limitation +
          (rate === "interaction"
            ? "\n\n種子 | 低突變率差 | 高突變率差 | 交互作用"
            : "\n\n種子 | 對照 | 實驗 | 配對差") +
          "\n---|---|---|---\n" +
          s.data
            .map((x) =>
              [x.seed, format(x.a), format(x.b), format(x.diff)].join(" | "),
            )
            .join("\n")
        );
      },
    ),
  );
  return (
    "# EvoWorld 批次實驗 · " +
    p.version +
    "\n\n" +
    origin +
    "。配對差以實驗減對照，比例為 0～1。以種子為單位重抽 10,000 次。缺值留空，未完成列不推算。\n\n" +
    JSON.stringify(p) +
    "\n\n" +
    engineVersion +
    " · " +
    windows[m] +
    "\n\n" +
    all.join("\n\n") +
    "\n\n種子 | 雨量 | 突變率 | 實停步 | 截止步 | 原值 | 分母\n---|---|---|---|---|---|---\n" +
    rows
      .map((a) =>
        [
          a.seed,
          a.rain,
          a.mutation,
          a.tick,
          a.end,
          a[m] ?? "—",
          denominator(a, m),
        ].join(" | "),
      )
      .join("\n") +
    "\n\n起始差異與漂變也可能影響結果。下一次可只改種子清單。"
  );
}
