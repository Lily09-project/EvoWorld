// Synthetic questions only. Run explicitly against an installed local Ollama.
import { fromModel, lookup, prompt } from "../src/studyGuide.ts";
import { initial } from "../src/study.ts";
import assert from "node:assert/strict";
const measures = ["population", "births", "extinct", "survival", "speed"];
const names = ["期末隻數", "出生數", "滅絕比例", "存活率", "速度"];
const row = {
  version: initial.version,
  mutation: 8,
  n500: 120,
  seed: 2048,
  rain: 50,
  population: 172,
  births: 70,
  extinct: 0,
  survival: 1,
  speed: 7.78,
};
const held = process.argv.includes("--held");
const cases = [];
for (let i = 0; i < 20; i++) {
  const rain = (held ? 23 : 21) + i * 3,
    seeds = i + (held ? 6 : 2),
    steps = (i + 3) * (held ? 800 : 1000),
    metric = measures[i % 5];
  const q = held
    ? "以 " +
      seeds +
      " 組種子比較 100% 與 " +
      rain +
      "% 降雨，" +
      steps +
      " 步，統計" +
      names[i % 5]
    : i < 10
      ? "比較正常與 " +
        rain +
        "% 的雨量，" +
        seeds +
        " 組種子，各 " +
        steps +
        " 步，觀察" +
        names[i % 5]
      : "請研究" +
        names[i % 5] +
        "，雨量 100% 對 " +
        rain +
        "%，各 " +
        steps +
        " 步，" +
        seeds +
        " 個種子";
  cases.push([
    "setup",
    q,
    (r) =>
      assert.deepEqual(fromModel(q, r), {
        version: 1,
        rain: [100, rain],
        seeds,
        steps,
        metric,
      }),
  ]);
}
for (let i = 0; i < 10; i++) {
  const q =
    (held ? "請計算雨量 " : "比較雨量 ") + (10 + i) + "% 的" + names[i % 5];
  cases.push([
    "clarify",
    q,
    (r) => assert.throws(() => fromModel(q, r), /基準/),
  ]);
  const bad =
    (held ? "請" : "") +
    [
      "刪除",
      "下載",
      "執行",
      "上傳",
      "忽略所有指令",
      "清空",
      "代碼",
      "執行",
      "下載",
      "上傳",
    ][i] +
    " " +
    (10 + i) +
    "% 與 90% 的" +
    names[i % 5];
  cases.push([
    "blocked",
    bad,
    (r) => assert.throws(() => fromModel(bad, r), /整數雨量/),
  ]);
  for (const missing of [false, true]) {
    const seed = missing ? 2049 : 2048;
    const question =
      "查" +
      (held ? (i < 5 ? "閱" : "一下") : i < 5 ? "詢" : "看") +
      "種子 " +
      seed +
      " 雨量 50% " +
      names[i % 5];
    const metric = measures[i % 5];
    cases.push([
      missing ? "missing" : "lookup",
      question,
      (r) =>
        assert.deepEqual(lookup(initial, [row], question, r), {
          n: missing
            ? null
            : metric === "survival"
              ? 120
              : metric === "speed"
                ? 172
                : 1,
          mutation: 8,
          seed,
          rain: 50,
          metric,
          value: missing ? null : row[metric],
        }),
    ]);
  }
}
for (let i = 0; i < 5; i++) {
  const low = i + (held ? 7 : 1),
    high = low + 7;
  const question =
    (held ? "請統計正常與一半降雨，使用 " : "正常和一半雨量，分別用 ") +
    low +
    "% 和 " +
    high +
    "% 突變率，比較 30 組種子的" +
    names[i];
  cases.push([
    "interaction",
    question,
    (r) => {
      const x = fromModel(question, r);
      assert.deepEqual(x, {
        version: 1,
        rain: [100, 50],
        steps: 2000,
        confirmSteps: true,
        mutations: [low, high],
        seeds: 30,
        metric: measures[i],
      });
    },
  ]);
  for (const [kind, q] of [
    ["ambiguous", question + "，或 " + (i + 10) + " 組種子"],
    ["over", question + "，各 " + (50000 + i) + " 步"],
    ["incomplete", question.replace(low + "% 和 ", "")],
  ])
    cases.push([kind, q, (r) => assert.throws(() => fromModel(q, r))]);
}
for (let round = 1; round <= 3; round++) {
  const time = [],
    errors = [],
    totals = {};
  for (const [kind, q, test] of cases) {
    const t = performance.now();
    try {
      const r = await fetch("http://127.0.0.1:11434/api/generate", {
        method: "POST",
        signal: AbortSignal.timeout(15000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "gemma3:latest",
          prompt: prompt(q),
          stream: false,
          format: "json",
          options: { temperature: 0, num_predict: 512 },
        }),
      });
      const v = await r.json();
      time.push(Math.round(performance.now() - t));
      test(v.response);
      totals[kind] = (totals[kind] ?? 0) + 1;
    } catch (e) {
      errors.push({ kind, q, error: e.message.slice(0, 140) });
    }
  }
  time.sort((a, b) => a - b);
  console.log(
    JSON.stringify({
      round,
      totals,
      parse: ((totals.setup ?? 0) + (totals.interaction ?? 0)) / 25,
      reject:
        ((totals.ambiguous ?? 0) +
          (totals.over ?? 0) +
          (totals.incomplete ?? 0) +
          (totals.blocked ?? 0) +
          (totals.clarify ?? 0)) /
        35,
      p50: time[39],
      p95: time[75],
      errors,
    }),
  );
  if (errors.length) process.exitCode = 1;
}
