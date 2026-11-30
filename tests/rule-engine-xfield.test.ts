// Task X.1: enabledIf, dateCompare, splitDate in the rule engine.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { evaluate } from "../core/rule-engine.ts";
import { parseModel, type InteractionModel, type Rule, type RuleImpl } from "../core/schema.ts";

const base = parseModel(JSON.parse(readFileSync("fixtures/imm5257/interaction_model.json", "utf8")) as InteractionModel);
const P = "form1.Page1.PersonalDetails.";
const IND = P + "AliasName.AliasNameIndicator.AliasNameIndicator";
const AF = P + "AliasName.AliasFamilyName";
const AG = P + "AliasName.AliasGivenName";
const FROM = P + "CurrentCOR.Row2.FromDate";
const TO = P + "CurrentCOR.Row2.ToDate";
const YR = P + "CORDates.FromYr", MM = P + "CORDates.FromMM", DD = P + "CORDates.FromDD";
const now = new Date(2026, 10, 30, 12, 0, 0); // local 2026-11-30
const opts = { now };

function rule(id: string, owner: string, impl: RuleImpl): Rule {
  return {
    id, somPath: owner, eventOrElement: "test", scriptHash: "a".repeat(64), status: "supported",
    ruleType: impl.kind === "splitDate" ? "calculate" : "cross-field", severity: "error", implementation: impl,
    message: `msg ${id}`,
    provenance: { sourceSomPath: "form1", sourceEvent: "test", sourceKind: "script", scriptHash: "a".repeat(64), translationMethod: "agent-assisted" },
  };
}
function withRules(...rules: Rule[]): InteractionModel {
  const m = structuredClone(base);
  m.rules = m.rules.filter((r) => !r.id.startsWith("validateForm#")); // isolate the engine from reviewed data
  m.rules.push(...rules);
  return m;
}

const aliasOnlyIfYes = rule("alias", IND, {
  kind: "enabledIf", when: { op: "notEquals", field: IND, value: "N" }, targets: [AF, AG], clearWhenDisabled: true,
});

test("enabledIf: targets disabled and their values dropped when the condition is false", () => {
  const m = withRules(aliasOnlyIfYes);
  const ev = evaluate(m, { [IND]: "N", [AF]: "SMITH" }, opts);
  assert.equal(ev.fieldState[AF].enabled, false);
  assert.equal(ev.fieldState[AG].enabled, false);
  assert.equal(ev.values[AF], undefined);
  const on = evaluate(m, { [IND]: "Y", [AF]: "SMITH" }, opts);
  assert.equal(on.fieldState[AF].enabled, true);
  assert.equal(on.values[AF], "SMITH");
});

test("enabledIf: a disabled required field has no required issue and shows not required", () => {
  const m = withRules(aliasOnlyIfYes);
  m.fields.find((f) => f.somPath === AF)!.required = true;
  m.rules.push(rule("req-af", AF, { kind: "required", emptyValues: [""] }));
  assert.ok(!evaluate(m, { [IND]: "N" }, opts).issues.some((i) => i.somPath === AF));
  assert.equal(evaluate(m, { [IND]: "N" }, opts).fieldState[AF].required, false);
  assert.ok(evaluate(m, { [IND]: "Y" }, opts).issues.some((i) => i.somPath === AF));
});

test("enabledIf: conditions on a disabled field see it as empty (fixed point)", () => {
  const STATUS = P + "CurrentCOR.Row2.Status", OTHER = P + "CurrentCOR.Row2.Other";
  const m = withRules(
    rule("a", IND, { kind: "enabledIf", when: { op: "equals", field: IND, value: "Y" }, targets: [STATUS], clearWhenDisabled: true }),
    rule("b", STATUS, { kind: "enabledIf", when: { op: "equals", field: STATUS, value: "06" }, targets: [OTHER], clearWhenDisabled: true }),
  );
  const ev = evaluate(m, { [IND]: "N", [STATUS]: "06", [OTHER]: "x" }, opts);
  assert.equal(ev.fieldState[STATUS].enabled, false);
  assert.equal(ev.fieldState[OTHER].enabled, false);
  assert.equal(ev.values[OTHER], undefined);
});

test("Cond operators: in, not, all, any, empty", () => {
  const S = P + "CurrentCOR.Row2.Status";
  const mk = (when: Parameters<typeof evaluate>[0]["rules"][number]["implementation"] & object) => when;
  const m = withRules(rule("c", S, mk({
    kind: "enabledIf", clearWhenDisabled: false, targets: [FROM],
    when: { op: "all", of: [{ op: "not", cond: { op: "in", field: S, values: ["01", "02", "07", "08"] } }, { op: "any", of: [{ op: "notEmpty", field: S }, { op: "empty", field: IND }] }] },
  })));
  assert.equal(evaluate(m, { [S]: "03" }, opts).fieldState[FROM].enabled, true);
  assert.equal(evaluate(m, { [S]: "07" }, opts).fieldState[FROM].enabled, false);
  assert.equal(evaluate(m, { [S]: "", [IND]: "Y" }, opts).fieldState[FROM].enabled, false);
});

test("dateCompare: From must be <= today; empty passes; ref operand compares two fields", () => {
  const m = withRules(
    rule("from", FROM, { kind: "dateCompare", left: { field: FROM }, op: "<=", right: { today: "date" }, format: "YYYY-MM-DD" }),
    rule("to", TO, { kind: "dateCompare", left: { field: TO }, op: ">", right: { field: FROM }, format: "YYYY-MM-DD" }),
  );
  const ids = (v: Record<string, string>) => evaluate(m, v, opts).issues.filter((i) => i.code === "dateCompare").map((i) => i.ruleId);
  assert.deepEqual(ids({ [FROM]: "2026-11-30" }), []);
  assert.deepEqual(ids({ [FROM]: "2026-12-01" }), ["from"]);
  assert.deepEqual(ids({}), []);
  assert.deepEqual(ids({ [FROM]: "2026-11-20", [TO]: "2026-11-19" }), ["to"]);
  assert.deepEqual(ids({ [FROM]: "2026-11-20", [TO]: "2026-11-21" }), []);
  assert.deepEqual(ids({ [FROM]: "20261120", [TO]: "2026-11-20" }), ["to"]); // edit picture normalises
});

test("dateCompare on a disabled field is not checked", () => {
  const m = withRules(
    rule("off", IND, { kind: "enabledIf", when: { op: "equals", field: IND, value: "Y" }, targets: [FROM], clearWhenDisabled: true }),
    rule("from", FROM, { kind: "dateCompare", left: { field: FROM }, op: "<=", right: { today: "date" }, format: "YYYY-MM-DD" }),
  );
  assert.ok(!evaluate(m, { [IND]: "N", [FROM]: "2099-01-01" }, opts).issues.some((i) => i.ruleId === "from"));
});

test("splitDate writes the derived parts; blank or invalid clears them", () => {
  const m = withRules(rule("split", FROM, { kind: "splitDate", source: { field: FROM }, format: "YYYY-MM-DD", year: YR, month: MM, day: DD }));
  const ev = evaluate(m, { [FROM]: "20250307" }, opts);
  assert.deepEqual([ev.values[YR], ev.values[MM], ev.values[DD]], ["2025", "03", "07"]);
  const blank = evaluate(m, {}, opts);
  assert.deepEqual([blank.values[YR], blank.values[MM], blank.values[DD]], ["", "", ""]);
  const bad = evaluate(m, { [FROM]: "2025-02-30" }, opts);
  assert.deepEqual([bad.values[YR], bad.values[MM], bad.values[DD]], ["", "", ""]);
});

test("splitDate may only write derived fields", () => {
  const m = withRules(rule("split", FROM, { kind: "splitDate", source: { field: FROM }, format: "YYYY-MM-DD", year: AF, month: MM, day: DD }));
  assert.throws(() => evaluate(m, { [FROM]: "2025-03-07" }, opts), /derived/);
});

test("deterministic: same input twice gives deep-equal output", () => {
  const m = withRules(aliasOnlyIfYes);
  const v = { [IND]: "N", [AF]: "X" };
  assert.deepEqual(evaluate(m, v, opts), evaluate(m, v, opts));
});

test("requiredIf: target required only while the condition holds and the target is enabled", () => {
  const S = P + "CurrentCOR.Row2.Status";
  const m = withRules(
    rule("dates-on", S, { kind: "enabledIf", when: { op: "not", cond: { op: "in", field: S, values: ["01"] } }, targets: [FROM], clearWhenDisabled: true }),
    rule("dates-req", S, { kind: "requiredIf", when: { op: "in", field: S, values: ["03", "01"] }, targets: [FROM] }),
  );
  const req = (v: Record<string, string>) => evaluate(m, v, opts).issues.some((i) => i.somPath === FROM && i.code === "required");
  assert.equal(req({ [S]: "03" }), true);
  assert.equal(evaluate(m, { [S]: "03" }, opts).fieldState[FROM].required, true);
  assert.equal(req({ [S]: "03", [FROM]: "2026-01-01" }), false);
  assert.equal(req({ [S]: "02" }), false);
  assert.equal(req({ [S]: "01" }), false); // condition holds but the target is disabled
});

test("pattern: trimmed value tested; empty allowed; failure is a 'pattern' issue", () => {
  const F = P + "Name.FamilyName";
  const m = withRules(rule("p", F, { kind: "pattern", source: "^[A-Z][A-Z' -]*$", flags: "", normalize: "trim", allowEmpty: true, name: "test" }));
  const has = (v: string) => evaluate(m, { [F]: v }, opts).issues.some((i) => i.ruleId === "p" && i.code === "pattern");
  assert.equal(has("O'NEIL"), false);
  assert.equal(has("  O'NEIL  "), false);
  assert.equal(has("R2D2"), true);
  assert.equal(has(""), false);
});
