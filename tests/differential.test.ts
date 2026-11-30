// Task 3.6: differential tests. The form's own util/val functions run in a node:vm sandbox
// (test-only; never in the app) and must accept and reject the same inputs as the translated
// rules, run through the real engine.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import { evaluate } from "../core/rule-engine.ts";
import { parseModel, type InteractionModel } from "../core/schema.ts";
import { forAll } from "../core/test-harness.ts";
import { parseXml } from "../plugins/xfa/src/datasets.ts";

const root = parseXml(readFileSync("out/inspect/packet_template.xml", "utf8")).documentElement!;
const objectText = (n: string) => Array.from(root.getElementsByTagName("script")).find((s) => s.getAttribute("name") === n)!.textContent!;
const model = parseModel(JSON.parse(readFileSync("fixtures/imm5257/interaction_model.json", "utf8")) as InteractionModel);

/** The form's `util` script object, loaded as-is. */
function original(): { validateFormat(t: string, v: string): [boolean]; validateField(t: string, v: string): boolean; trim(v: string): string } {
  const ctx: Record<string, unknown> = { console: { show() {}, println() {} }, messages: { getMessage: (k: string) => k }, xfa: {} };
  vm.runInNewContext(objectText("util"), ctx);
  ctx.util = ctx; // the script object refers to itself as util.*
  return ctx as never;
}
const util = original();
const now = new Date(); // util.validateField reads the real clock, so the engine gets the same
const opts = { now };

const P = "form1.Page1.PersonalDetails.";
const ALPHABET = "AZaz09 -'.,/&\"éÉœ*#!?()[]{}<>\\@_~+=;:%^$`|\u2713\u4e2d\t";
const ruleIssue = (somPath: string, code: string, values: Record<string, string>) =>
  evaluate(model, values, opts).issues.some((i) => i.somPath === somPath && i.code === code);

const CASES: { type: string; field: string; extra?: Record<string, string> }[] = [
  { type: "Name", field: P + "Name.FamilyName" },
  { type: "POB", field: P + "PlaceBirthCity" },
  { type: "Digits", field: P + "UCIClientID" },
  { type: "Open Text", field: P + "CurrentCOR.Row2.Other", extra: { [P + "CurrentCOR.Row2.Status"]: "06" } },
  { type: "Date", field: P + "DOBYear" },
];

for (const c of CASES) {
  test(`util.validateFormat("${c.type}") ≡ translated pattern × 300`, async () => {
    await forAll(`diff-${c.type}`, 300, (g) => {
      const raw = g.string(ALPHABET, 1, 8);
      const trimmed = util.trim(raw);
      if (trimmed === "") return; // empty is the required rule's business on both sides
      const want = util.validateFormat(c.type, trimmed)[0];
      const got = !ruleIssue(c.field, "pattern", { ...c.extra, [c.field]: raw });
      assert.equal(got, want, `input ${JSON.stringify(raw)}`);
    });
  });
}

test('util.validateField("DOBYear") + isStars ≡ year range rule × 300', async () => {
  await forAll("diff-DOBYear", 300, (g) => {
    const v = g.pick(["*", "**", "***", "****", "*****", String(1800 + g.int(300)), String(g.int(10000))]);
    const want = util.validateFormat("Date", v)[0] && util.validateField("DOBYear", v);
    const got = !evaluate(model, { [P + "DOBYear"]: v }, opts).issues.some((i) => i.somPath === P + "DOBYear" && !["required", "picture"].includes(i.code));
    assert.equal(got, want, `year ${JSON.stringify(v)}`);
  });
});

test('util.validateField("Month") + isStars ≡ month range rule × 200', async () => {
  await forAll("diff-Month", 200, (g) => {
    const v = g.pick(["*", "**", "***", "****", "*****", String(g.int(20)), "0" + g.int(10)]);
    const want = util.validateFormat("Date", v)[0] && util.validateField("Month", v);
    // Only script-derived rules are compared; the num{99} display-picture warning (XFA
    // formatTest, a separate mechanism) is not part of validateField.
    const got = !evaluate(model, { [P + "DOBMonth"]: v }, opts).issues.some((i) => i.somPath === P + "DOBMonth" && !["required", "picture"].includes(i.code));
    assert.equal(got, want, `month ${JSON.stringify(v)}`);
  });
});
