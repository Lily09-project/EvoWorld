import test from "node:test";
import assert from "node:assert/strict";
import { account, ancestralPath, indexOfWorld } from "../src/pedigree.ts";
import { defaults } from "../src/engine.ts";
import { fresh, replay, checkpoint } from "../src/session.ts";
for (const config of [
  { ...defaults, mutation: 0 },
  { ...defaults, ecology: true },
  { ...defaults, brain: true, count: 12 },
]) {
  test("lineage, energy, fork, rewind " + JSON.stringify(config), async () => {
    const log = fresh(config);
    log.tick = 1800;
    log.fork = 600;
    log.commands = [0, 1, 0, 1].map((side, i) => ({
      side,
      tick: 600,
      kind: i === 0 ? "feed" : i === 3 ? "clear" : "rain",
      value: side ? 0.5 : 1,
      x: 80,
      y: 50,
    }));
    const before = replay({ ...log, tick: 600 });
    const mark = checkpoint(before, 600, 4);
    const worlds = replay(log);
    assert.deepEqual(replay(JSON.parse(JSON.stringify(log)), mark), worlds);
    for (const [side, w] of worlds.entries()) {
      const all = [...w.dead, ...w.animals].sort((a, b) => a.id - b.id);
      const index = indexOfWorld(w);
      for (const root of all.filter((a) => !a.parent)) {
        const rows = index.query(w, root.id).members;
        assert.deepEqual(
          rows.map((a) => [a.id, a.parent]),
          all.filter((a) => a.family === root.id).map((a) => [a.id, a.parent]),
        );
        for (const a of rows)
          assert.equal(ancestralPath(rows, a.id).length, a.generation);
      }
      for (const a of [
        all.find((a) => a.captured),
        all.find((a) => a.species === "hunter"),
        all.find((a) => a.children),
        all.at(-1),
      ]) {
        if (!a) continue;
        const result = await account(log, [mark], side, a, w.tick, () => true);
        assert(result && Math.abs(result.error) < 1e-6);
        assert.equal(result.birth, 45 * a.children);
      }
      for (const [i, r] of w.history.entries())
        if (i)
          assert.equal(
            w.history[i - 1].food +
              r.added! +
              r.recycled! -
              r.eaten! -
              r.removed!,
            r.food,
          );
      const earlier = before[side];
      assert(
        indexOfWorld(earlier)
          .query(earlier, 1)
          .roster.reduce((n, r) => n + r.total, 0) ===
          earlier.next - 1,
      );
      assert.throws(() => indexOfWorld(earlier).query(earlier, earlier.next));
    }
  });
}
test("cancellable accounting leaves world unchanged", async () => {
  const log = { ...fresh(), tick: 800 };
  const w = replay(log)[0];
  assert.equal(
    await account(
      log,
      [],
      0,
      w.animals.find((a) => !a.parent)!,
      w.tick,
      () => false,
    ),
    undefined,
  );
  assert.deepEqual(w, replay(log)[0]);
});
