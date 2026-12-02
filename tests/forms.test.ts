// Task K.18 (necropolis-kit K11): IRCC reuse terms. Official PDFs are not committed, the pins
// match the models, a changed copy is refused, and every form is attributed.
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
// @ts-expect-error plain JavaScript module without types
import { FORMS } from "../scripts/fetch-forms.mjs";

const pins = FORMS as { form: string; file: string; url: string; sha256: string; fixture: string }[];
const run = (args: string[], env: Record<string, string>) => spawnSync("node", ["scripts/fetch-forms.mjs", ...args], { env: { ...process.env, NO_FIXTURE_COPY: "1", ...env }, encoding: "utf8" });

test("no PDF is tracked by git", () => {
  assert.equal(execFileSync("git", ["ls-files", "*.pdf", "**/*.pdf"], { encoding: "utf8" }).trim(), "");
});

test("the pinned hashes are the ones the interaction models were built from", () => {
  const model = (p: string) => JSON.parse(readFileSync(p, "utf8")).form.sha256;
  assert.equal(pins.find((f) => f.form === "IMM 5257")!.sha256, model("fixtures/imm5257/interaction_model.json"));
  assert.equal(pins.find((f) => f.form === "IMM 5645")!.sha256, model("fixtures/imm5645/interaction_model.json"));
});

test("offline: verified copies pass, a changed copy is refused with exit 1, a missing one exits 2", () => {
  const dir = mkdtempSync(join(tmpdir(), "forms-"));
  for (const f of pins) copyFileSync(f.fixture, join(dir, f.file));
  assert.equal(run(["--offline"], { FORMS_DIR: dir }).status, 0);
  const bytes = readFileSync(join(dir, pins[0].file));
  bytes[bytes.length - 10] ^= 1;
  writeFileSync(join(dir, pins[0].file), bytes);
  const bad = run(["--offline"], { FORMS_DIR: dir });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /REFUSED IMM 5257: .*newer version/);
  assert.equal(run(["--offline"], { FORMS_DIR: mkdtempSync(join(tmpdir(), "forms-empty-")) }).status, 2);
});

test("forms/SOURCES.md attributes every form under the canada.ca terms", () => {
  const src = readFileSync("forms/SOURCES.md", "utf8");
  for (const f of pins) {
    assert.ok(src.includes(f.url), f.url);
    assert.ok(src.includes(f.sha256), f.sha256);
  }
  for (const t of ["Application for visitor visa (temporary resident visa)", "Family Information Form – Visitors, Students and Workers", "Immigration, Refugees and Citizenship Canada",
    "copy of an official work that is published by the Government of Canada", "has not been produced in affiliation with, or with the endorsement of, the Government of Canada",
    "https://www.canada.ca/en/transparency/terms.html"]) assert.ok(src.includes(t), t);
});

test("README and NOTICE carve forms/ out of the MIT license", () => {
  for (const p of ["README.md", "NOTICE"]) assert.match(readFileSync(p, "utf8"), /`?forms\/`? is not (covered by|licensed under) the MIT/i, p);
});

test("the local setup and tests run the fetch script (the Pages workflow must not: tests/site.test.ts)", () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8")).scripts;
  assert.equal(pkg.pretest, "node scripts/fetch-forms.mjs");
  assert.match(readFileSync("README.md", "utf8"), /node scripts\/fetch-forms\.mjs/);
});

test("every committed IRCC model carries the attribution of its source.json", () => {
  for (const f of ["imm5257", "imm5645"]) {
    const a = JSON.parse(readFileSync(`fixtures/${f}/interaction_model.json`, "utf8")).form.attribution;
    const src = JSON.parse(readFileSync(`plugins/xfa/forms/${f}/source.json`, "utf8"));
    assert.deepEqual(a, { title: src.title, author: src.author, url: src.url, statement: src.statement }, f);
    assert.equal(a.author, "Immigration, Refugees and Citizenship Canada");
    assert.ok(a.statement.includes(`a copy of the version available at ${a.url}`), f);
    assert.equal(pins.find((p) => p.form === f.toUpperCase().replace("IMM", "IMM "))!.url, a.url, f);
  }
});

test("parseModel rejects an attribution with an empty field or a statement without the URL", async () => {
  const { parseModel } = await import("../core/schema.ts");
  const m = JSON.parse(readFileSync("fixtures/imm5645/interaction_model.json", "utf8"));
  assert.throws(() => parseModel({ ...m, form: { ...m.form, attribution: { ...m.form.attribution, author: " " } } }), /attribution\.author/);
  assert.throws(() => parseModel({ ...m, form: { ...m.form, attribution: { ...m.form.attribution, statement: "a copy" } } }), /statement must name/);
});

test("SOURCES.md and NOTICE: no redistribution, no Government of Canada symbols, per-form copy statement", () => {
  for (const p of ["forms/SOURCES.md", "NOTICE"]) {
    const t = readFileSync(p, "utf8").replace(/\s+/g, " ");
    assert.match(t, /does not redistribute IRCC forms/, p);
    assert.match(t, /uses no Government of Canada symbols/, p);
    for (const f of pins) assert.ok(t.includes(`a copy of the version available at ${f.url}`), `${p}: ${f.form}`);
  }
});
