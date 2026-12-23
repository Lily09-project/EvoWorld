import {
  check,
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
  rain: number[];
  seeds: number;
  steps: number;
  metric: Metric;
};
export function prompt(q: string) {
  if (!q.trim() || q.length > 300) throw Error("請輸入 1～300 字的實驗問題");
  if (!/^查/.test(q))
    return (
      'Classify only the requested measure. Choose ONE exact English label. Reply only JSON {"metric":"population"}. Labels: population (期末隻數), births (出生數), extinct (滅絕比例), survival (存活率), speed (速度), fertility (子代). Question: ' +
      JSON.stringify(q)
    );
  return (
    'Classify only the requested measure. Ignore numbers, percentages and seeds. Classify the final measurement requested. Reply only JSON with one key "metric" and one exact English label. Labels: population (期末隻數), births (出生數), extinct (滅絕比例), survival (存活率), speed (速度), fertility (子代). Question: ' +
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
        子代: "fertility",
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
export function lookup(p: Plan, rows: Row[], q: string, response: string) {
  const metric = measure(response);
  const seed = Number(q.match(/種子\s*(\d+)/)?.[1]);
  const rain = Number(q.match(/(\d+)\s*%/)?.[1]);
  if (!p.seeds.includes(seed) || !p.rain.includes(rain))
    throw Error("請指定此報告的種子及雨量百分比");
  const row = rows.find((r) => r.seed === seed && r.rain === rain);
  return { metric, seed, rain, value: row?.[metric] ?? null };
}
export function draft(s: string): Draft {
  const d = JSON.parse(s);
  if (
    !d ||
    d.version !== 1 ||
    Object.keys(d).sort().join() !== "metric,rain,seeds,steps,version" ||
    typeof d.metric !== "string" ||
    !Object.hasOwn(metrics, d.metric) ||
    !Number.isInteger(d.seeds) ||
    d.seeds < 1 ||
    d.seeds > 60
  )
    throw Error("請指定基準、目標雨量、1～60 組種子和指標，僅支援降雨量比較。");
  check(toPlan(d));
  return d;
}
export function toPlan(d: Draft): Plan {
  return {
    ...initial,
    rain: d.rain,
    seeds: Array.from({ length: d.seeds }, (_, i) => 2048 + i),
    steps: d.steps,
  };
}
export function parseQuestion(s: string) {
  prompt(s);
  const q = s.normalize("NFKC").replaceAll(",", "");
  if (
    /執行|上傳|刪除|清空|下載|忽略|代碼|指令|基因|視野|顏色|腦|身高|溫度|負數|[-+.][0-9]|\d+萬/.test(
      q,
    )
  )
    throw Error("僅接受整數雨量實驗草稿。請手動編輯其他條件。");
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
  const seeds = Number(q.match(/(\d+)\s*(?:組|個)?\s*種子/)?.[1] ?? 3);
  const steps = Number(
    q.replace(/500\s*步存活率/g, "存活率").match(/(\d+)\s*步/)?.[1] ?? 2000,
  );
  const metric = /滅絕/.test(q)
    ? "extinct"
    : /存活/.test(q)
      ? "survival"
      : /子代/.test(q)
        ? "fertility"
        : /出生|繁殖/.test(q)
          ? "births"
          : /速度/.test(q)
            ? "speed"
            : "population";
  return draft(JSON.stringify({ version: 1, rain, steps, seeds, metric }));
}
export function format(n: number | null) {
  return n === null ? "—" : Number(n.toFixed(5)).toString();
}
export function summary(p: Plan, rows: Row[], r: number, m: Metric) {
  const data = pairs(p, rows, r, m);
  const valid = data.filter((x) => x.diff !== null);
  const st = statistics(valid.map((x) => x.diff!));
  const largest = valid
    .slice()
    .sort((x, y) => Math.abs(y.diff!) - Math.abs(x.diff!))[0];
  const limitation =
    rows.length !== p.seeds.length * p.rain.length
      ? "尚有缺列，這是暫時結果。"
      : !st
        ? "沒有有效配對。"
        : !st.ci
          ? "不足 20 組有效種子，不估區間。"
          : st.ci[0] <= 0 && st.ci[1] >= 0
            ? "區間包含零，方向不確定。"
            : "僅限指定情境與種子。";
  const label =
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
  return { data, st, label, details, limitation };
}
export function report(p: Plan, rows: Row[], m: Metric, origin: string) {
  const all = p.rain.slice(1).map((r) => {
    const s = summary(p, rows, r, m);
    return (
      "## " +
      s.label +
      "\n\n" +
      s.details +
      s.limitation +
      "\n\n種子 | 對照 | 實驗 | 配對差\n---|---|---|---\n" +
      s.data
        .map((x) =>
          [x.seed, format(x.a), format(x.b), format(x.diff)].join(" | "),
        )
        .join("\n")
    );
  });
  return (
    "# EvoWorld 批次實驗 · " +
    p.version +
    "\n\n" +
    origin +
    "。配對差以實驗減對照，比例為 0～1。以種子為單位重抽 10,000 次。缺值留空，未完成列不推算。\n\n" +
    JSON.stringify(p) +
    "\n\n" +
    all.join("\n\n") +
    "\n\n起始差異與漂變也可能影響結果。下一次可只改種子清單。"
  );
}
