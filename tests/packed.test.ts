import test from "node:test";
import assert from "node:assert/strict";
import {
  apply,
  create,
  CROWD,
  DAY,
  defaults,
  limitOf,
  step,
  type Animal,
  type Config,
} from "../src/engine.ts";
import { historyOf } from "../src/archive.ts";
import { know, pack, unpack } from "../src/packed.ts";
import {
  checkpoint,
  frame,
  fresh,
  replay,
  validate,
  type Frame,
  type Log,
  type Snapshot,
} from "../src/session.ts";

// Fields that are absent and fields that are undefined mean the same here.
const plain = (view: Frame) =>
  JSON.parse(JSON.stringify({ ...view, food: [...view.food] }));
const worlds: [string, Partial<Config>, number][] = [
  ["classic", {}, 12],
  ["food chain", { ecology: true }, 12],
  [
    "seasons",
    { ecology: true, seasonal: true, migrate: true, corridor: true },
    12,
  ],
  ["crowded", { crowd: true, count: 600 }, 9],
];
for (const [name, change, days] of worlds)
  test("packed frames rebuild the exact world: " + name, () => {
    const w = create({ ...defaults, ...change });
    // The page's own copy, sent whole once like after opening a world.
    let page = structuredClone(frame(w)),
      known = know(w),
      sent = 0,
      births = 0,
      histories = 0;
    const members = new Map(
      page.animals.map((a): [number, Animal] => [a.id, a]),
    );
    for (let n = 1; n <= days * DAY; n++) {
      step(w);
      if (n === 3 * DAY)
        apply(w, { tick: w.tick, kind: "clear", value: 1, x: 80, y: 50 });
      if (n % 7) continue;
      const dead = historyOf(w).since(sent);
      sent = historyOf(w).length;
      const packed = pack(w, known);
      known = know(w);
      births += packed.joined.length;
      if (packed.history) histories++;
      // Transferring detaches the block, exactly like postMessage.
      const { food, moved, ...rest } = packed;
      page = unpack(
        structuredClone(
          { ...rest, food, moved },
          { transfer: [moved.buffer, food.buffer] },
        ),
        page,
        members,
        dead,
      );
      if (n % 91 === 0 || n > days * DAY - 7) {
        assert.deepEqual(plain(page), plain(structuredClone(frame(w))));
        assert.equal(members.size, w.animals.length);
      }
    }
    assert(births > 20 && sent > 0);
    // The last day ends between two frames.
    assert.equal(histories, days - 1, "history is sent once a day");
  });
test("a crowded world settles well above the standard limit's reach", () => {
  const w = create({ ...defaults, crowd: true, count: 1000 });
  assert.equal(limitOf(w), 5000);
  assert.equal(limitOf(create(defaults)), 2000);
  for (let n = 0; n < 15 * DAY; n++) step(w);
  assert(w.animals.length > 2500, String(w.animals.length));
  assert(w.animals.length < CROWD.limit);
});
test("crowded worlds are limited to the model that stays stable", () => {
  const log = (change: Partial<Config>) =>
    fresh({ ...defaults, ...change }) as Log;
  validate(log({ crowd: true, count: CROWD.start }));
  assert.throws(() => validate(log({ crowd: true, count: CROWD.start + 1 })));
  assert.throws(() => validate(log({ count: 501 })));
  assert.throws(() => validate(log({ crowd: true, ecology: true })));
  assert.throws(() => validate(log({ crowd: true, brain: true })));
  assert.throws(() => validate(log({ crowd: 1 as unknown as boolean })));
});
test("checkpoints kept while rebuilding a save lead to the same world", () => {
  const log: Log = {
    ...fresh(defaults),
    tick: 23 * DAY + 60,
    fork: 10 * DAY,
    commands: [
      { side: 0, tick: 5 * DAY, kind: "feed", value: 1, x: 70, y: 50 },
      { side: 1, tick: 10 * DAY, kind: "rain", value: 0.5, x: 0, y: 0 },
      { side: 0, tick: 15 * DAY, kind: "clear", value: 1, x: 90, y: 50 },
    ],
  };
  const kept: Snapshot[] = [],
    days: number[] = [];
  const direct = replay(log);
  const watched = replay(log, undefined, (w, tick, offset) => {
    days.push(tick);
    if (tick % (5 * DAY) === 0) kept.push(checkpoint(w, tick, offset));
  });
  assert.deepEqual(watched, direct);
  assert.equal(days.length, 24);
  assert.deepEqual(
    kept.map((p) => [p.tick / DAY, p.offset, p.worlds.length]),
    [
      [5, 0, 1],
      [10, 1, 1],
      [15, 2, 2],
      [20, 3, 2],
    ],
  );
  for (const point of kept) assert.deepEqual(replay(log, point), direct);
});
