// Task 3.5: property tests with the seeded harness. Replay a failure with PBT_SEED=<seed>.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildReview } from "../apps/ircc-visa/src/review.ts";
import { buildSteps } from "../apps/ircc-visa/src/steps.ts";
import { evaluate } from "../core/rule-engine.ts";
import { parseModel, type InteractionModel } from "../core/schema.ts";
import { forAll, gen } from "../core/test-harness.ts";
import { getDatasetValue } from "../plugins/xfa/src/datasets.ts";
import { fillXfa } from "../plugins/xfa/src/fill.ts";
import { inspectXfa } from "../plugins/xfa/src/inspect.ts";
import { PdfDocument } from "../plugins/xfa/src/pdf/document.ts";
import { verifyFill } from "../plugins/xfa/src/verify.ts";
import { findPacket, packetText } from "../plugins/xfa/src/xfa.ts";
import { minimalXfaPdf } from "./helpers/minimal-xfa.ts";

const model = parseModel(JSON.parse(readFileSync("fixtures/imm5257/interaction_model.json", "utf8")) as InteractionModel);
const opts = { now: new Date(2026, 10, 30, 12, 0, 0) };
// Any character XML 1.0 can hold, including markup-significant ones and accents.
const TEXT = "ABCxyz019 &<>\"'-é\u00e0\u4e2d/\\\t";

async function read(pdf: Uint8Array, path: string): Promise<string> {
  const doc = await PdfDocument.load(pdf);
  return getDatasetValue(await packetText(doc, await findPacket(doc, "datasets")), path);
}

test("harness: same seed gives the same values; failures name the seed", async () => {
  assert.equal(gen(7).string(TEXT, 5, 5), gen(7).string(TEXT, 5, 5));
  await assert.rejects(forAll("demo", 3, (_g, run) => assert.notEqual(run, 2), 42), /PBT_SEED=42, run 2/);
});

test("P4.1 write-read round-trip × 100 (minimal form)", async () => {
  const original = minimalXfaPdf();
  await forAll("P4.1", 100, async (g) => {
    const v = { "form1/Applicant/FamilyName": g.string(TEXT, 0, 30), "form1/Applicant/GivenName": g.string(TEXT, 0, 30) };
    const filled = await fillXfa(original, v);
    for (const [k, want] of Object.entries(v)) assert.equal(await read(filled, k), want);
  });
});

test("P4.2 incremental compose × 50 (minimal form)", async () => {
  const original = minimalXfaPdf();
  await forAll("P4.2", 50, async (g) => {
    const v1 = { "form1/Applicant/FamilyName": g.string(TEXT, 1, 20) };
    const v2 = { "form1/Applicant/GivenName": g.string(TEXT, 1, 20) };
    const once = await fillXfa(original, v1);
    const twice = await fillXfa(once, v2);
    const checks = await verifyFill(original, twice, { ...v1, ...v2 });
    assert.deepEqual(checks.filter((c) => !c.ok), []);
  });
});

test("P4.1 on IMM 5257 × 3 (real AESV2 form)", async () => {
  const original = new Uint8Array(readFileSync("fixtures/imm5257/imm5257e.pdf"));
  await forAll("P4.1-imm5257", 3, async (g) => {
    const v = {
      "form1/Page1/PersonalDetails/Name/FamilyName": g.string(TEXT, 1, 40),
      "form1/Page1/PersonalDetails/PlaceBirthCity": g.string(TEXT, 1, 40),
    };
    const filled = await fillXfa(original, v);
    for (const [k, want] of Object.entries(v)) assert.equal(await read(filled, k), want);
  });
});

/** Random page-1 answers: options from the model, short strings, dates, stars, blanks. */
function randomValues(g: ReturnType<typeof gen>): Record<string, string> {
  const v: Record<string, string> = {};
  for (const f of model.fields) {
    if (f.role !== "input" || g.int(3) === 0) continue;
    if (f.options?.length) v[f.somPath] = g.pick(f.options).value;
    else if (f.uiType === "dateTimeEdit") v[f.somPath] = `${1990 + g.int(50)}-${String(1 + g.int(12)).padStart(2, "0")}-${String(1 + g.int(31)).padStart(2, "0")}`;
    else v[f.somPath] = g.pick(["", "**", "12", "SMITH", "O'NEIL", "R2D2", " A ", g.string(TEXT, 1, 10)]);
  }
  return v;
}

test("P5.1 determinism × 100 (random page-1 answers)", async () => {
  await forAll("P5.1", 100, (g) => {
    const v = randomValues(g);
    assert.deepEqual(evaluate(model, v, opts), evaluate(model, v, opts));
  });
});

test("P5.2 requiredIf: condition holds and target enabled + empty → an issue on the target × 100", async () => {
  await forAll("P5.2", 100, (g) => {
    const v = randomValues(g);
    const ev = evaluate(model, v, opts);
    for (const f of model.fields) {
      const s = ev.fieldState[f.somPath];
      if (s.enabled && s.required && f.role === "input" && (ev.values[f.somPath] ?? "").trim() === "") {
        assert.ok(ev.issues.some((i) => i.somPath === f.somPath && i.code === "required"), f.somPath);
      }
    }
  });
});

test("P6.1 every field reachable in exactly one step", () => {
  const all = buildSteps(model).flatMap((s) => s.fields.map((f) => f.somPath));
  assert.deepEqual([...all].sort(), model.fields.map((f) => f.somPath).sort());
});

test("P7.1 / P7.2 review lists every answered enabled field and every skipped rule × 100", async () => {
  await forAll("P7", 100, (g) => {
    const v = randomValues(g);
    const ev = evaluate(model, v, opts);
    const r = buildReview(model, v, ev, false);
    const answered = model.fields.filter((f) => f.role === "input" && (ev.values[f.somPath] ?? "").trim() !== "").map((f) => f.somPath);
    assert.deepEqual(r.answers.map((a) => a.somPath).sort(), answered.sort());
    assert.equal(r.skippedFilled.length + r.skippedOther.length, model.rules.filter((x) => x.status !== "supported").length);
  });
});

test("P1.1 inspect is deterministic; P1.2 counts by UI type sum to the total", async () => {
  const pdf = new Uint8Array(readFileSync("fixtures/imm5257/imm5257e.pdf"));
  const a = await inspectXfa(pdf), b = await inspectXfa(pdf);
  assert.equal(JSON.stringify(a.report), JSON.stringify(b.report));
  const t = a.report.template as { fields: number; field_ui_types: Record<string, number> };
  assert.equal(Object.values(t.field_ui_types).reduce((x, y) => x + y, 0), t.fields);
});
