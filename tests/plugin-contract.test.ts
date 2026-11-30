// necropolis-kit K1.3: every plugin exposes the contract.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { RevivalPlugin } from "../core/plugin.ts";
import { xfaPlugin } from "../plugins/xfa/src/plugin.ts";
import { xfdlPlugin } from "../plugins/xfdl/src/plugin.ts";

const plugins: RevivalPlugin[] = [xfaPlugin, xfdlPlugin];

for (const p of plugins) {
  test(`${p.id}: id, technology, file type and the four verbs`, () => {
    assert.match(p.id, /^[a-z][a-z0-9-]*$/);
    assert.ok(p.technology.length > 0);
    assert.match(p.file.extension, /^[a-z0-9]+$/);
    for (const verb of ["inspect", "map", "verify", "prepare"] as const) assert.equal(typeof p[verb], "function", verb);
  });
}
