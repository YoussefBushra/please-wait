// Task 1.9: rule engine v0 (load gate, status gate, required, fieldState).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { EngineError, evaluate } from "../core/rule-engine.ts";
import { parseModel, type InteractionModel, type Rule } from "../core/schema.ts";

const model = parseModel(JSON.parse(readFileSync("fixtures/imm5257/interaction_model.json", "utf8")) as InteractionModel);
const opts = { now: new Date("2026-11-30T12:00:00Z") };
const FAMILY = "form1.Page1.PersonalDetails.Name.FamilyName";

const clone = (): InteractionModel => structuredClone(model);

test("blank required field gives an issue with somPath and caption", () => {
  const ev = evaluate(model, {}, opts);
  const issue = ev.issues.find((i) => i.somPath === FAMILY);
  assert.ok(issue);
  assert.equal(issue.code, "required");
  assert.equal(issue.severity, "error");
  assert.ok(issue.caption.startsWith("Family name"));
  assert.equal(ev.issues.filter((i) => i.somPath.startsWith("form1.Page1.")).length, 16);
});

test("a filled required field clears its issue; whitespace-only does not", () => {
  assert.ok(!evaluate(model, { [FAMILY]: "SPIKETEST" }, opts).issues.some((i) => i.somPath === FAMILY));
  assert.ok(evaluate(model, { [FAMILY]: "   " }, opts).issues.some((i) => i.somPath === FAMILY));
});

test("unsupported and needs-review rules are not executed and are listed in skipped", () => {
  const ev = evaluate(model, {}, opts);
  const unsupported = model.rules.filter((r) => r.status !== "supported");
  assert.equal(ev.skipped.length, unsupported.length);
  assert.ok(ev.skipped.every((s) => s.rule.status !== "supported"));
});

test("skipped marks whether the field has a value", () => {
  const rule = model.rules.find((r) => r.status === "unsupported" && model.fields.some((f) => f.somPath === r.somPath))!;
  const filled = evaluate(model, { [rule.somPath]: "x" }, opts).skipped.find((s) => s.rule.id === rule.id)!;
  const blank = evaluate(model, {}, opts).skipped.find((s) => s.rule.id === rule.id)!;
  assert.equal(filled.fieldFilled, true);
  assert.equal(blank.fieldFilled, false);
});

function needsReview(m: InteractionModel): Rule {
  const r = m.rules.find((x) => x.somPath === FAMILY && x.status === "supported")!;
  r.status = "needs-review";
  r.reason = "test";
  return r;
}

test("needs-review is skipped unless an override matches ruleId and scriptHash", () => {
  const m = clone();
  const r = needsReview(m);
  assert.ok(evaluate(m, {}, opts).skipped.some((s) => s.rule.id === r.id));
  assert.ok(!evaluate(m, {}, opts).issues.some((i) => i.somPath === FAMILY));

  m.overrides.push({ ruleId: r.id, scriptHash: r.scriptHash, by: "t", at: "2026-11-30", note: "n" });
  const ev = evaluate(m, {}, opts);
  assert.ok(!ev.skipped.some((s) => s.rule.id === r.id));
  assert.ok(ev.issues.some((i) => i.somPath === FAMILY));
});

test("an override with a stale hash is ignored", () => {
  const m = clone();
  const r = needsReview(m);
  m.overrides.push({ ruleId: r.id, scriptHash: "0".repeat(64), by: "t", at: "2026-11-30", note: "n" });
  assert.ok(evaluate(m, {}, opts).skipped.some((s) => s.rule.id === r.id));
});

test("a forged rule kind throws EngineError(unknown-rule)", () => {
  const m = clone();
  const r = m.rules.find((x) => x.status === "supported")!;
  (r.implementation as { kind: string }).kind = "eval";
  assert.throws(() => evaluate(m, {}, opts), (e) => e instanceof EngineError && e.code === "unknown-rule");
});

test("a rule on an unknown owner throws EngineError(unknown-rule)", () => {
  const m = clone();
  m.rules[0].somPath = "form1.Nope";
  assert.throws(() => evaluate(m, {}, opts), (e) => e instanceof EngineError && e.code === "unknown-rule");
});

test("a supported rule kind the engine cannot run yet fails closed", () => {
  const m = clone();
  const r = m.rules.find((x) => x.status === "supported")!;
  r.implementation = { kind: "clearIf", when: { op: "empty", field: r.somPath }, target: r.somPath };
  assert.throws(() => evaluate(m, {}, opts), (e) => e instanceof EngineError && e.code === "unimplemented-rule");
});

test("fieldState carries the static required flag and enabled=true", () => {
  const ev = evaluate(model, {}, opts);
  assert.deepEqual(ev.fieldState[FAMILY], { enabled: true, required: true });
  assert.equal(Object.keys(ev.fieldState).length, model.fields.length);
});

test("same input twice gives deep-equal output (P5.1)", () => {
  const input = { [FAMILY]: "A" };
  assert.deepEqual(evaluate(model, input, opts), evaluate(model, input, opts));
});

test("evaluate does not mutate model or input", () => {
  const before = JSON.stringify(model);
  const input = { [FAMILY]: "A" };
  evaluate(model, input, opts);
  assert.equal(JSON.stringify(model), before);
  assert.deepEqual(input, { [FAMILY]: "A" });
});
