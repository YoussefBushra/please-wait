// necropolis-kit K1.4: core/ knows no plugin and no app.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { assignSteps } from "../core/plugin.ts";

const files = (d: string): string[] => readdirSync(d).flatMap((n) => {
  const p = join(d, n);
  return statSync(p).isDirectory() ? files(p) : p.endsWith(".ts") ? [p] : [];
});

test("no file in core/ imports from plugins/ or apps/", () => {
  for (const f of files("core")) {
    for (const m of readFileSync(f, "utf8").matchAll(/from\s+["']([^"']+)["']/g)) {
      assert.doesNotMatch(m[1], /(^|\/)(plugins|apps)\//, `${f} imports ${m[1]}`);
    }
  }
});

test("no form- or technology-specific words in core/ui", () => {
  for (const f of files("core/ui")) {
    assert.doesNotMatch(readFileSync(f, "utf8"), /IRCC|IMM ?5257|Adobe|XFA|XFDL/, f);
  }
});

test("assignSteps: exact fields win, then prefixes; uncovered → 'Other fields'; empty steps dropped", () => {
  const s = assignSteps(["a.x", "a.y", "b.z", "c.w"], [
    { id: "one", title: "One", prefixes: ["a."] },
    { id: "two", title: "Two", fields: ["a.y"] },
    { id: "none", title: "None", prefixes: ["q."] },
  ], () => "unused");
  assert.deepEqual(s, [
    { id: "one", title: "One", fields: ["a.x"] },
    { id: "two", title: "Two", fields: ["a.y"] },
    { id: "other", title: "Other fields", fields: ["b.z", "c.w"] },
  ]);
});
