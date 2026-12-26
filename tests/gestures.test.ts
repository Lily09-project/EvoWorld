import test from "node:test";
import assert from "node:assert/strict";
import { pinch, whole, type Point } from "../src/gestures.ts";

const center: Point = [200, 125],
  cell = 2.5;
const under = (v: { x: number; y: number; z: number }, [x, y]: Point) => [
  v.x + (x - center[0]) / (cell * v.z),
  v.y + (y - center[1]) / (cell * v.z),
];
const close = (a: number[], b: number[]) =>
  a.forEach((n, i) => assert(Math.abs(n - b[i]) < 1e-9, a + " / " + b));

test("the spot between two fingers stays there while zooming and moving", () => {
  const from = { x: 70, y: 45, z: 1.5 };
  const points = [
    [150, 100],
    [210, 140],
  ] as const;
  const now = [
    [120, 90],
    [260, 190],
  ] as const;
  const next = pinch({ view: from, points }, now, cell, center);
  assert(next.z > 3);
  close(under(next, [190, 140]), under(from, [180, 120]));
  const moved = pinch(
    { view: from, points },
    [
      [170, 100],
      [230, 140],
    ],
    cell,
    center,
  );
  assert.equal(moved.z, 1.5);
  close([moved.x, moved.y], [70 - 20 / (cell * 1.5), 45]);
});
test("zoom keeps its limits, the island returns to full view and stays reachable", () => {
  const grip = {
    view: { x: 20, y: 80, z: 2 },
    points: [
      [100, 100],
      [200, 100],
    ] as const,
  };
  const spread = (d: number) =>
    [[200 - d, 100] as const, [200 + d, 100] as const] as const;
  assert.deepEqual(pinch(grip, spread(5), cell, center), whole);
  assert.equal(pinch(grip, spread(5000), cell, center).z, 7);
  const far = pinch(
    grip,
    [
      [5000, 5000],
      [5100, 5000],
    ],
    cell,
    center,
  );
  assert.deepEqual([far.x, far.y], [0, 0]);
  // Two fingers on the same spot must not divide by zero.
  const same = [
    [100, 100],
    [100, 100],
  ] as const;
  assert(
    Number.isFinite(pinch({ ...grip, points: same }, same, cell, center).x),
  );
});
