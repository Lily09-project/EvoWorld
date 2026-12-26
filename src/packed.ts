import type { Animal, RecordRow, World } from "./engine.ts";
import { frame, type Frame } from "./session.ts";

// While the clock runs, the page already knows every animal's genes and parents.
// Sending only the numbers that change, as one transferred block, replaces cloning thousands of objects.
const numbers = [
  "id",
  "x",
  "y",
  "angle",
  "v",
  "energy",
  "target",
  "children",
  "lastBirth",
  "home",
  "settled",
  "entered",
  "goal",
  "decided",
] as const;
const flags = ["intent", "captured", "fleeing"] as const;
const width = numbers.length + 1;
export type Packed = Omit<Frame, "animals" | "history"> & {
  moved: Float64Array<ArrayBuffer>;
  joined: Animal[];
  history?: RecordRow[];
};
/** What the page has already received from one world. */
export type Known = { next: number; day: number };
export const know = (w: World): Known => ({
  next: w.next,
  day: w.history.at(-1)?.day ?? 0,
});
// Neural animals carry a decision list that changes with every inference, so they are sent whole.
export const canPack = (w: World) => !w.config.brain;

export function pack(w: World, known: Known): Packed {
  const moved = new Float64Array(w.animals.length * width);
  const joined: Animal[] = [];
  let at = 0;
  for (const a of w.animals) {
    // NaN stands for a field this animal does not have.
    for (const key of numbers) moved[at++] = a[key] ?? NaN;
    let bits = 0;
    for (let i = 0; i < flags.length; i++) {
      const value = a[flags[i]];
      if (value !== undefined) bits |= (value ? 3 : 1) << (2 * i);
    }
    moved[at++] = bits;
    if (a.id >= known.next) joined.push(a);
  }
  const { animals: _, history, ...rest } = frame(w);
  return {
    ...rest,
    moved,
    joined,
    ...(know(w).day === known.day ? {} : { history }),
  };
}
/** Applies a packed frame to the animals the page already holds. */
export function unpack(
  packed: Packed,
  before: Frame,
  members: Map<number, Animal>,
  gone: { id: number }[],
): Frame {
  const { moved, joined, history = before.history, ...rest } = packed;
  for (const a of joined) members.set(a.id, a);
  for (const { id } of gone) members.delete(id);
  const animals: Animal[] = new Array(moved.length / width);
  for (let n = 0, at = 0; n < animals.length; n++) {
    const a = (animals[n] = members.get(moved[at])!);
    for (const key of numbers) {
      const value = moved[at++];
      if (value === value) a[key] = value;
      else if (a[key] !== undefined) a[key] = undefined!;
    }
    const bits = moved[at++];
    for (let i = 0; i < flags.length; i++) {
      const value = (bits >> (2 * i)) & 3;
      if (value) a[flags[i]] = value === 3;
      else if (a[flags[i]] !== undefined) a[flags[i]] = undefined;
    }
  }
  return { ...rest, animals, history };
}
