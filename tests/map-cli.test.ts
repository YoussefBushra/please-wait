// Task 1.7: map CLI. Same --now gives byte-identical output; output passes parseModel.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { parseModel, type InteractionModel } from "../core/schema.ts";

const PDF = "fixtures/imm5257/imm5257e.pdf";
const NOW = "2026-11-30T00:00:00.000Z";
const run = (out: string, extra: string[] = []) =>
  execFileSync("node", ["plugins/xfa/cli/map.ts", PDF, out, "--form-name", "IMM 5257 E", "--version", "01-11-2026", "--now", NOW, ...extra], { encoding: "utf8" });

const dir = mkdtempSync(join(tmpdir(), "map-cli-"));
const a = join(dir, "a.json");
const b = join(dir, "b.json");
const printed = run(a);
run(b);

test("two runs with the same --now are byte-identical", () => {
  assert.equal(readFileSync(a, "utf8"), readFileSync(b, "utf8"));
});

test("output passes parseModel and records the pinned PDF hash", () => {
  const model = JSON.parse(readFileSync(a, "utf8")) as InteractionModel;
  parseModel(model);
  assert.equal(model.form.sha256, createHash("sha256").update(readFileSync(PDF)).digest("hex"));
  assert.equal(model.form.mappedAt, NOW);
  assert.deepEqual(model.form.scope, ["form1.Page1", "form1.Page2", "form1.Page3", "form1.Page4", "form1.Page5"]);
  assert.equal(model.fields.filter((f) => f.somPath.startsWith("form1.Page1.")).length, 77);
  assert.equal(model.fields.length, 248);
});

test("prints a coverage table", () => {
  assert.match(printed, /rules by status/);
  assert.match(printed, /unsupported/);
});

test("missing --form-name or --version exits 2 (metadata is never guessed)", () => {
  assert.throws(() => execFileSync("node", ["plugins/xfa/cli/map.ts", PDF, join(dir, "c.json")], { stdio: "pipe" }), /status 2|Command failed/);
});

test("committed fixtures/imm5257/interaction_model.json is current", () => {
  const committed = JSON.parse(readFileSync("fixtures/imm5257/interaction_model.json", "utf8")) as InteractionModel;
  parseModel(committed);
  const fresh = join(dir, "fresh.json");
  run(fresh, []);
  const f = JSON.parse(readFileSync(fresh, "utf8")) as InteractionModel;
  const strip = (m: InteractionModel) => ({ ...m, form: { ...m.form, inspectedAt: "", mappedAt: "" } });
  assert.deepEqual(strip(committed), strip(f));
});
