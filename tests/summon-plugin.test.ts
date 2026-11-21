import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const SCRIPT = join(import.meta.dirname, "..", "tools", "summon-plugin.ts");

function sandbox(): string {
  const root = mkdtempSync(join(tmpdir(), "summon-"));
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "x", scripts: { test: "node --test" } }, null, 2) + "\n");
  return root;
}
const summon = (root: string, ...args: string[]) => spawnSync(process.execPath, [SCRIPT, ...args, "--root", root], { encoding: "utf8" });

test("summon-plugin scaffolds four verbs, CLI stubs, a failing test and package scripts", () => {
  const root = sandbox();
  try {
    const r = summon(root, "lotus-forms");
    assert.equal(r.status, 0, r.stderr);
    for (const verb of ["inspect", "map", "verify", "prepare"]) {
      const src = readFileSync(join(root, "plugins/lotus-forms/src", `${verb}.ts`), "utf8");
      assert.match(src, /TODO\(lotus-forms\)/);
      assert.doesNotMatch(src, /from "node:/, "src stubs must stay browser-compatible");
    }
    for (const verb of ["inspect", "map", "verify"]) assert.ok(existsSync(join(root, "plugins/lotus-forms/cli", `${verb}.ts`)));
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    assert.equal(pkg.scripts["inspect:lotus-forms"], "node plugins/lotus-forms/cli/inspect.ts");
    assert.equal(pkg.scripts["map:lotus-forms"], "node plugins/lotus-forms/cli/map.ts");
    assert.equal(pkg.scripts["verify:lotus-forms"], "node plugins/lotus-forms/cli/verify.ts");
    assert.equal(pkg.scripts.test, "node --test", "existing scripts are kept");

    // The generated test must fail until the plugin is implemented.
    // Drop NODE_TEST_CONTEXT so the child runs as its own test run, not as a subtest of this one.
    const { NODE_TEST_CONTEXT: _, ...env } = process.env;
    const t = spawnSync(process.execPath, ["--test", join(root, "tests/lotus-forms.test.ts")], { encoding: "utf8", env });
    assert.notEqual(t.status, 0, "scaffolded test should fail");
    assert.match(t.stdout + t.stderr, /not implemented/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("summon-plugin refuses existing plugins and bad names with exit code 2 and writes nothing", () => {
  const root = sandbox();
  try {
    mkdirSync(join(root, "plugins/lotus-forms"), { recursive: true });
    const before = readFileSync(join(root, "package.json"), "utf8");
    for (const name of ["lotus-forms", "LotusForms", "lotus_forms", "-x", "xfa"]) {
      const r = summon(root, name);
      assert.equal(r.status, 2, `${name}: ${r.stderr}`);
    }
    assert.equal(summon(root).status, 2, "missing name");
    assert.equal(readFileSync(join(root, "package.json"), "utf8"), before);
    assert.ok(!existsSync(join(root, "tests")));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
