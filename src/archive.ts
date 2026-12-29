import type { Animal, World } from "./engine.ts";

// Full blocks are immutable and shared by checkpoints. Only the open tail is copied.
const blockSize = 128;
const fields = [
  "id",
  "family",
  "parent",
  "generation",
  "born",
  "lastBirth",
  "x",
  "y",
  "angle",
  "v",
  "energy",
  "target",
  "children",
  "speed",
  "sight",
  "threshold",
  "turn",
  "died",
] as const;
const width = fields.length;
const deathIndex = fields.indexOf("died");
const xIndex = fields.indexOf("x");
const yIndex = fields.indexOf("y");
export class Archive {
  private blocks: Float64Array[] = [];
  private extra = new Map<number, Partial<Animal>>();
  length = 0;
  append(a: Animal) {
    const index = this.length++,
      row = index % blockSize;
    if (!row) this.blocks.push(new Float64Array(width * blockSize));
    const block = this.blocks.at(-1)!;
    for (let i = 0; i < width; i++) block[row * width + i] = a[fields[i]]!;
    if (
      a.weights.length ||
      a.decision ||
      Object.keys(a).some(
        (k) =>
          k !== "weights" &&
          k !== "decision" &&
          !fields.includes(k as (typeof fields)[number]),
      )
    ) {
      const rest: Partial<Animal> = { ...a };
      for (const f of fields) delete rest[f];
      this.extra.set(index, rest);
    }
  }
  read(index: number) {
    if (index < 0 || index >= this.length) return;
    const block = this.blocks[Math.floor(index / blockSize)],
      offset = (index % blockSize) * width;
    const a = {} as Animal;
    for (let i = 0; i < width; i++) a[fields[i]] = block[offset + i];
    a.weights = [];
    if (a.parent) a.decision = undefined;
    const extra = this.extra.get(index);
    return extra ? Object.assign(a, structuredClone(extra)) : a;
  }
  since(start = 0) {
    const rows: Animal[] = [];
    for (let i = start; i < this.length; i++) rows.push(this.read(i)!);
    return rows;
  }
  positionsSince(tick: number, visit: (x: number, y: number) => void) {
    for (let i = this.length - 1; i >= 0; i--) {
      const block = this.blocks[Math.floor(i / blockSize)];
      const offset = (i % blockSize) * width;
      if (block[offset + deathIndex] <= tick) break;
      visit(block[offset + xIndex], block[offset + yIndex]);
    }
  }
  find(id: number) {
    for (let i = this.length - 1; i >= 0; i--)
      if (
        this.blocks[Math.floor(i / blockSize)][(i % blockSize) * width] === id
      )
        return this.read(i);
  }
  copy() {
    const other = new Archive();
    other.blocks = this.blocks.slice();
    if (this.length % blockSize)
      other.blocks[this.blocks.length - 1] = this.blocks.at(-1)!.slice();
    other.length = this.length;
    other.extra = new Map(this.extra);
    return other;
  }
}
const stores = new WeakMap<World, Archive>();
export function attach(world: World, archive = new Archive()) {
  stores.set(world, archive);
  Object.defineProperty(world, "dead", {
    enumerable: true,
    configurable: true,
    get: () => archive.since(),
  });
  return world;
}
export function historyOf(world: World) {
  let archive = stores.get(world);
  if (!archive) {
    archive = new Archive();
    for (const a of world.dead) archive.append(a);
    attach(world, archive);
  }
  return archive;
}
export function copyWorld(world: World) {
  const archive = historyOf(world);
  const snapshot = Object.fromEntries(
    Object.keys(world)
      .filter((k) => k !== "dead")
      .map((k) => [k, world[k as keyof World]]),
  );
  return attach(structuredClone(snapshot) as World, archive.copy());
}
