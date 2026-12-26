import { test } from "node:test";
import assert from "node:assert/strict";
import {
  continues,
  KEEP,
  newRun,
  obsolete,
  separate,
  worthKeeping,
  type AutoSave,
} from "../src/storage.ts";
import { defaults } from "../src/engine.ts";
import { fresh, type Log } from "../src/session.ts";
import { check, initial, jobs, run } from "../src/study.ts";
import { recover, sound } from "../src/studyStore.ts";

const at = (tick: number, extra: Partial<Log> = {}): Log => ({
  ...fresh(),
  tick,
  ...extra,
});
const feed = {
  side: 0,
  tick: 50,
  kind: "feed",
  value: 1,
  x: 5,
  y: 5,
} as const;
const save = (key: string, savedAt: number, log = at(4000)): AutoSave => ({
  key,
  savedAt,
  log,
});

test("an untouched opening world is not worth keeping, any choice is", () => {
  assert.equal(worthKeeping(at(999)), false);
  assert.equal(worthKeeping(at(1000)), true);
  assert.equal(worthKeeping(at(60, { commands: [feed] })), true);
  assert.equal(worthKeeping(fresh({ ...defaults, seed: 7 })), true);
});
test("each page load has its own key and never lists others as obsolete", () => {
  assert.notEqual(newRun(1, 0.1), newRun(1, 0.2));
  const old = save("auto/a", 10, at(3917));
  assert.deepEqual(obsolete([old], "auto/b", at(1000)), []);
  assert.deepEqual(obsolete([old, save("auto", 0)], "auto/b", at(1000)), []);
});
test("a resumed record is replaced only by its unchanged continuation", () => {
  const old = save("auto/a", 10, at(4000, { commands: [feed] }));
  const next = at(5000, { commands: [feed] });
  assert.deepEqual(obsolete([old], "auto/b", next, old), ["auto/a"]);
  // Another tab kept writing to the record after it was read here.
  assert.deepEqual(
    obsolete([{ ...old, savedAt: 11 }], "auto/b", next, old),
    [],
  );
  for (const other of [
    at(3999, { commands: [feed] }),
    at(5000),
    at(5000, { commands: [{ ...feed, x: 6 }] }),
    { ...next, config: { ...defaults, seed: 1 } },
  ]) {
    assert.equal(continues(old.log, other), false);
    assert.deepEqual(obsolete([old], "auto/b", other, old), []);
  }
});
test("only the oldest records beyond the limit are pruned", () => {
  const list = Array.from({ length: KEEP + 1 }, (_, i) =>
    save("auto/" + i, i + 1),
  );
  assert.deepEqual(obsolete(list, "auto/new", at(2000)), ["auto/1", "auto/0"]);
  assert.deepEqual(obsolete(list, "auto/0", at(2000)), ["auto/1"]);
  // Idle visits push out other idle visits before a world the user changed.
  list[0] = save("auto/0", 1, at(1200, { commands: [feed] }));
  assert.deepEqual(obsolete(list, "auto/new", at(2000)), ["auto/2", "auto/1"]);
});
test("another world or a long rewind is separated, a short rewind is not", () => {
  const old = at(4000, { commands: [feed] });
  const later = at(5000, { commands: [feed] });
  assert.equal(separate(old, later, false), false);
  assert.equal(separate(old, later, true), false);
  assert.equal(separate(old, at(3000, { commands: [feed] }), false), false);
  assert.equal(separate(old, at(1200, { commands: [feed] }), false), true);
  // Loading a longer world must not erase the edits made in the current one.
  assert.equal(separate(old, at(9000), true), true);
});
test("damaged study rows are dropped and other engines are left alone", () => {
  const plan = check({ ...initial, steps: 600 });
  const rows = jobs(plan)
    .slice(0, 3)
    .map((j) => run(plan, j.seed, j.rain, j.mutation));
  const stored = { engine: "evo/1.6", plan, rows };
  assert.deepEqual(recover(stored), { plan, rows, lost: 0 });
  const damaged = [
    rows[0],
    { ...rows[1], births: "9" },
    rows[0],
    null,
    { ...rows[2], seed: 1 },
  ];
  assert.deepEqual(sound(plan, damaged), [rows[0]]);
  assert.equal(recover({ ...stored, rows: damaged })?.lost, 4);
  assert.deepEqual(recover({ ...stored, rows: undefined })?.rows, []);
  for (const broken of [
    null,
    {},
    { ...stored, engine: "evo/1.5" },
    { ...stored, plan: {} },
  ])
    assert.equal(recover(broken), null);
});
