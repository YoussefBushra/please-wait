// Seeded property-test runner (design §8). Browser-compatible: no node: imports.
// A failing run reports its seed; set PBT_SEED to replay it exactly.

export interface Gen {
  /** Integer in [0, n). */
  int(n: number): number;
  pick<T>(xs: readonly T[]): T;
  /** String of length [min, max] drawn from `alphabet`. */
  string(alphabet: string, min: number, max: number): string;
  bool(): boolean;
}

/** mulberry32: small, fast, good enough for test data. */
export function gen(seed: number): Gen {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const g: Gen = {
    int: (n) => Math.floor(next() * n),
    pick: (xs) => xs[g.int(xs.length)],
    string: (alphabet, min, max) => {
      const chars = [...alphabet];
      const len = min + g.int(max - min + 1);
      let s = "";
      for (let i = 0; i < len; i++) s += chars[g.int(chars.length)];
      return s;
    },
    bool: () => next() < 0.5,
  };
  return g;
}

/** Runs `prop` `runs` times with seeds derived from `seed` (default: PBT_SEED or a fixed value). */
export async function forAll(
  name: string,
  runs: number,
  prop: (g: Gen, run: number) => void | Promise<void>,
  seed: number = defaultSeed(),
): Promise<void> {
  for (let run = 0; run < runs; run++) {
    const s = (seed + run * 0x9e3779b9) >>> 0;
    try {
      await prop(gen(s), run);
    } catch (e) {
      const err = e as Error;
      err.message = `${name}: failed on run ${run} (replay with PBT_SEED=${seed}, run ${run}, case seed ${s})\n${err.message}`;
      throw err;
    }
  }
}

function defaultSeed(): number {
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.PBT_SEED;
  const n = env === undefined ? NaN : Number(env);
  return Number.isFinite(n) ? n >>> 0 : 20261130;
}
