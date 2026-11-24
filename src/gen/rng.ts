/** Детермінований генератор випадкових чисел: те саме зерно — та сама дилема. */
export type Rng = () => number;

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedFor(runSeed: number, index: number): number {
  return (Math.imul(runSeed ^ 0x9e3779b9, 2654435761) + Math.imul(index + 1, 40503)) >>> 0;
}

export const int = (r: Rng, a: number, b: number): number => a + Math.floor(r() * (b - a + 1));
export const pick = <T>(r: Rng, arr: readonly T[]): T => arr[Math.floor(r() * arr.length)];

export function shuffle<T>(r: Rng, arr: readonly T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Зважений вибір. */
export function weighted<T>(r: Rng, items: { item: T; w: number }[]): T | undefined {
  const total = items.reduce((s, x) => s + Math.max(0, x.w), 0);
  if (total <= 0) return undefined;
  let t = r() * total;
  for (const x of items) {
    t -= Math.max(0, x.w);
    if (t <= 0) return x.item;
  }
  return items[items.length - 1].item;
}
