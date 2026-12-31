import assert from "node:assert/strict";
import { wild, advanceWild } from "../src/wild.ts";
import { DAY } from "../src/engine.ts";
for (const hard of [false, true]) {
  const s = wild(2048, hard),
    w = s.world;
  const seasons = new Set(),
    hazards = new Set();
  for (let i = 0; i < 100; i++) {
    advanceWild(s, DAY);
    seasons.add(w.env.season);
    if (s.hazard) hazards.add(s.hazard);
    assert(w.animals.every((a) => Number.isFinite(a.x + a.y + a.energy)));
    assert(s.events.length <= 100);
    if (!w.animals.length) break;
  }
  console.log({
    hard,
    days: w.tick / DAY,
    alive: w.animals.length,
    seasons: [...seasons],
    hazards: [...hazards],
  });
  if (!hard) assert.equal(seasons.size, 4);
  else assert.equal(hazards.size, 2);
}
