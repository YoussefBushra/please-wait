// Task 1.11: nothing reachable from core/ or the browser entry points imports a node: module.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";

const IMPORT = /(?:^|\n)\s*(?:import|export)\s[^;]*?from\s+["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;

function reachable(entries: string[]): Map<string, string[]> {
  const seen = new Map<string, string[]>();
  const stack = entries.map((e) => resolve(e));
  while (stack.length) {
    const file = stack.pop()!;
    if (seen.has(file)) continue;
    const specs: string[] = [];
    const src = readFileSync(file, "utf8");
    for (const m of src.matchAll(IMPORT)) specs.push(m[1] ?? m[2]);
    seen.set(file, specs);
    for (const s of specs) if (s.startsWith(".")) stack.push(resolve(dirname(file), s));
  }
  return seen;
}

function tsFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? tsFiles(p) : p.endsWith(".ts") ? [p] : [];
  });
}

test("prepare.ts and everything in core/ reach no node: import", () => {
  const graph = reachable(["plugins/xfa/src/prepare.ts", "plugins/xfa/src/map/model.ts", "plugins/xfdl/src/plugin.ts", ...tsFiles("core")]);
  const offenders = [...graph].filter(([, specs]) => specs.some((s) => s.startsWith("node:")));
  assert.deepEqual(offenders.map(([f]) => f), []);
});

test("the walk really follows imports (negative control)", () => {
  const graph = reachable(["plugins/xfa/src/prepare.ts"]);
  assert.ok([...graph.keys()].some((f) => f.endsWith("fill.ts")));
  assert.ok([...graph.keys()].some((f) => f.endsWith("rule-engine.ts")));
  const cli = reachable(["plugins/xfa/cli/map.ts"]);
  assert.ok([...cli].some(([, specs]) => specs.some((s) => s.startsWith("node:"))));
});

test("no browser-reachable file mentions fetch, XMLHttpRequest, WebSocket or sendBeacon", () => {
  const graph = reachable(["plugins/xfa/src/prepare.ts", "plugins/xfdl/src/plugin.ts", ...tsFiles("core")]);
  for (const f of graph.keys()) {
    assert.doesNotMatch(readFileSync(f, "utf8"), /\b(fetch|XMLHttpRequest|WebSocket|sendBeacon)\b/, f);
  }
});
