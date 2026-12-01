// Tasks 1.13, 1.14 (controlFor) and 1.15 (review view-model).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { controlFor } from "../core/ui/controls.ts";
import { buildReview } from "../core/ui/review.ts";
import { buildSteps } from "../core/ui/steps.ts";
import { evaluate } from "../core/rule-engine.ts";
import { parseModel, type InteractionModel } from "../core/schema.ts";

const model = parseModel(JSON.parse(readFileSync("fixtures/imm5257/interaction_model.json", "utf8")) as InteractionModel);
import { VALUES } from "./helpers/imm-values.ts";
const opts = { now: new Date("2026-11-30T12:00:00Z") };
const field = (suffix: string) => model.fields.find((f) => f.somPath.endsWith(suffix))!;

// ── 1.13 steps
test("every field is in exactly one step (P6.1)", () => {
  const steps = buildSteps(model);
  const all = steps.flatMap((s) => s.fields.map((f) => f.somPath));
  assert.equal(all.length, model.fields.length);
  assert.equal(new Set(all).size, model.fields.length);
});

test("pages 1-5 become the steps of steps.json, in order, with no 'Other fields'", () => {
  assert.deepEqual(buildSteps(model).map((s) => s.id), [
    "application", "names", "birth", "citizenship", "previous", "applying", "marital",
    "previous-marriage", "languages", "passport", "national-id", "us-card", "address", "phone",
    "visit", "education", "employment", "background", "consent", "barcodes",
  ]);
});

test("within a step, fields keep template order", () => {
  const order = new Map(model.fields.map((f, i) => [f.somPath, i]));
  for (const s of buildSteps(model)) {
    const idx = s.fields.map((f) => order.get(f.somPath)!);
    assert.deepEqual(idx, [...idx].sort((a, b) => a - b));
  }
});

// ── 1.14 controls
test("controlFor maps widgets to controls", () => {
  assert.deepEqual(controlFor(field("Name.FamilyName")), { kind: "text", maxLength: 100, inputMode: "text" });
  assert.equal(controlFor(field("DOBMonth")).kind, "text");
  assert.equal((controlFor(field("DOBMonth")) as { inputMode: string }).inputMode, "numeric");
  assert.equal(controlFor(field("CurrentCOR.Row2.FromDate")).kind, "date");
  assert.equal(controlFor(field("Sex.Sex")).kind, "select");
  assert.equal(controlFor(field("PCRIndicator")).kind, "radio");
  assert.equal(controlFor(model.fields.find((f) => f.uiType === "button")!).kind, "derived");
});

test("a choiceList whose options could not be read is unavailable, never free text", () => {
  const { options: _, ...noOptions } = field("Sex.Sex");
  assert.equal(controlFor(noOptions).kind, "unavailable");
});

test("unknown widget kinds are unavailable", () => {
  assert.equal(controlFor({ ...field("Name.FamilyName"), uiType: "signature", role: "input" }).kind, "unavailable");
});

// ── 1.15 review
const review = (values: Record<string, string>, ack: boolean) =>
  buildReview(model, values, evaluate(model, values, opts), ack);

test("lists every non-empty input answer, with option labels (P7.1)", () => {
  const r = review(VALUES, true);
  assert.equal(r.answers.length, Object.keys(VALUES).length);
  const citizenship = r.answers.find((a) => a.somPath.endsWith("Citizenship.Citizenship"))!;
  assert.notEqual(citizenship.display, VALUES[citizenship.somPath]);
});

test("lists every unsupported or needs-review rule; ones on filled fields first (P7.2)", () => {
  const r = review(VALUES, true);
  const unsupported = model.rules.filter((x) => x.status !== "supported").length;
  assert.equal(r.skippedFilled.length + r.skippedOther.length, unsupported);
  assert.ok(r.skippedFilled.length > 0);
  assert.ok(r.skippedFilled.every((s) => s.fieldFilled));
  assert.ok(r.skippedOther.every((s) => !s.fieldFilled));
});

test("canDownload needs zero errors and the acknowledgement", () => {
  assert.equal(review(VALUES, true).canDownload, true);
  assert.equal(review(VALUES, false).canDownload, false);
  assert.equal(review({}, true).canDownload, false);
});

test("checkButton with two options is a checkbox (on = first option)", () => {
  const f = { ...field("Name.FamilyName"), uiType: "checkButton" as const, options: [{ value: "on", label: "Yes" }, { value: "off", label: "No" }] };
  assert.deepEqual(controlFor(f), { kind: "check", on: "on", off: "off" });
  assert.equal(controlFor({ ...f, options: undefined }).kind, "unavailable");
});
