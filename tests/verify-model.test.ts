// Task 1.8: verifyModel checks a committed model against the official PDF's template.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { parseModel, type InteractionModel } from "../core/schema.ts";
import { verifyModel } from "../plugins/xfa/src/verify-model.ts";

const PDF = new Uint8Array(readFileSync("fixtures/imm5257/imm5257e.pdf"));
const model = parseModel(JSON.parse(readFileSync("fixtures/imm5257/interaction_model.json", "utf8")) as InteractionModel);
const failed = async (m: InteractionModel) => (await verifyModel(PDF, m)).filter((c) => !c.ok).map((c) => c.name);

test("passes on the committed model", async () => {
  assert.deepEqual(await failed(model), []);
});

test("fails when one script hash is altered (P2.1)", async () => {
  const m = structuredClone(model);
  m.rules.find((r) => r.provenance.sourceKind === "script" && !r.provenance.library)!.scriptHash = "0".repeat(64);
  assert.ok((await failed(m)).some((n) => /hash/.test(n)));
});

test("fails when a reviewed rule's library hash is altered (P2.1)", async () => {
  const m = structuredClone(model);
  const r = m.rules.find((x) => x.provenance.library?.length && x.status === "supported")!;
  r.provenance.library![0].fnHash = "0".repeat(64);
  assert.ok((await failed(m)).some((n) => /library/.test(n)));
});

test("fails when a dataPath is altered (P2.2)", async () => {
  const m = structuredClone(model);
  m.fields.find((f) => f.dataPath)!.dataPath = "form1/Page1/Nope";
  assert.ok((await failed(m)).some((n) => /dataPath/.test(n)));
});

test("fails when the same (somPath, event) appears with another hash (P3.2)", async () => {
  const m = structuredClone(model);
  const r = m.rules.find((x) => x.provenance.sourceKind === "script" && !x.provenance.library)!;
  m.rules.push({ ...structuredClone(r), id: r.id + "-dup", scriptHash: "1".repeat(64) });
  assert.ok((await failed(m)).some((n) => /duplicate/.test(n)));
});

test("fails when the PDF hash does not match", async () => {
  const m = structuredClone(model);
  m.form.sha256 = "0".repeat(64);
  assert.ok((await failed(m)).some((n) => /PDF/.test(n)));
});

test("npm run verify -- --model exits 0 on the committed model and 1 on a broken one", () => {
  const run = (modelPath: string) => {
    try {
      execFileSync("node", ["plugins/xfa/cli/verify.ts", "--model", "fixtures/imm5257/imm5257e.pdf", modelPath], { stdio: "pipe" });
      return 0;
    } catch (e) {
      return (e as { status: number }).status;
    }
  };
  assert.equal(run("fixtures/imm5257/interaction_model.json"), 0);
  const broken = structuredClone(model);
  broken.fields[0].sourceSha256 = "0".repeat(64);
  const p = join(mkdtempSync(join(tmpdir(), "vm-")), "m.json");
  writeFileSync(p, JSON.stringify(broken));
  assert.equal(run(p), 1);
});
