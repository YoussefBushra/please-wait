// Task K.13: onboarding IMM 5645. Validation pictures, the exclusive-checkbox translator, and a
// reproducible committed model.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { evaluate } from "../core/rule-engine.ts";
import { parseModel, type InteractionModel } from "../core/schema.ts";
import { mapSources } from "../plugins/xfa/src/map/sources.ts";
import { prepareXfa } from "../plugins/xfa/src/prepare.ts";
import { renderCheck } from "../plugins/xfa/src/render-check.ts";

const MODEL_FILE = "fixtures/imm5645/interaction_model.json";
const model = parseModel(JSON.parse(readFileSync(MODEL_FILE, "utf8")) as InteractionModel);
const now = new Date(2026, 11, 1, 12, 0, 0);
const S1 = "IMM_5645.page1.Subform1.";
const DOB = "IMM_5645.page1.SectionA.Applicant.AppDOB";

test("committed IMM 5645 model is what map produces from the pinned PDF", () => {
  const out = join(mkdtempSync(join(tmpdir(), "imm5645-")), "m.json");
  execFileSync("node", [
    "plugins/xfa/cli/map.ts", "fixtures/imm5645/imm5645e.pdf", out, "--form-name", "IMM 5645 E", "--version", "01-01-2021",
    "--scope", "IMM_5645.page1", "--reviewed", "none", "--steps", "plugins/xfa/forms/imm5645/steps.json", "--now", "2026-12-01T00:00:00.000Z",
  ], { stdio: "pipe" });
  assert.equal(readFileSync(out, "utf8"), readFileSync(MODEL_FILE, "utf8"));
});

test("IMM 5645: every rule is supported and deterministic (no agent translation needed)", () => {
  assert.equal(model.rules.length, 104);
  for (const r of model.rules) {
    assert.equal(r.status, "supported", r.id);
    assert.equal(r.provenance.translationMethod, "deterministic", r.id);
  }
  assert.equal(model.rules.filter((r) => r.implementation?.kind === "picture" && r.implementation.role === "validate").length, 18);
  assert.equal(model.rules.filter((r) => r.implementation?.kind === "forbidIf").length, 32);
});

test("validation picture: a wrong date format is one warning with the form's own message", () => {
  const ev = evaluate(model, { [DOB]: "01/02/1990" }, { now });
  const mine = ev.issues.filter((i) => i.somPath === DOB);
  assert.equal(mine.length, 1, "display picture must not report the same value again");
  assert.equal(mine[0].severity, "warning");
  assert.equal(mine[0].message, "Enter the date as YYYY-MM-DD, or click the down arrow to open the calendar.");
  assert.deepEqual(evaluate(model, { [DOB]: "1990-02-01" }, { now }).issues.filter((i) => i.somPath === DOB), []);
});

test("exclusive checkboxes: two application types checked is an error, one is fine", () => {
  const two = evaluate(model, { [S1 + "Visitor"]: "1", [S1 + "Student"]: "1" }, { now });
  assert.ok(two.issues.some((i) => i.ruleId === `${S1}Visitor|event:click` && i.severity === "error"));
  const one = evaluate(model, { [S1 + "Visitor"]: "1", [S1 + "Student"]: "0" }, { now });
  assert.deepEqual(one.issues.filter((i) => i.ruleId.endsWith("|event:click")), []);
});

const cb = (n: string, script = "", off = "0") =>
  `<field name="${n}"><ui><checkButton/></ui><caption><value><text>${n}</text></value></caption><items><integer>1</integer><integer>${off}</integer></items>` +
  (script ? `<event activity="click"><script contentType="application/x-javascript">${script}</script></event>` : "") + "</field>";
const tpl = (...fields: string[]) =>
  `<template xmlns="http://www.xfa.org/schema/xfa-template/3.3/"><subform name="F"><subform name="S">${fields.join("")}</subform></subform></template>`;
const clickRule = async (xml: string, owner: string) =>
  (await mapSources(xml, ["F"])).rules.find((r) => r.id === `F.S.${owner}|event:click`)!;

test("exclusiveClick translates only the exact uncheck-siblings pattern", async () => {
  const ok = await clickRule(tpl(cb("A", 'this.resolveNode("B").rawValue = "0";\nthis.resolveNode("C").rawValue = "0";'), cb("B"), cb("C")), "A");
  assert.equal(ok.status, "supported");
  assert.equal(ok.implementation?.kind, "forbidIf");
});

test("exclusiveClick leaves look-alikes unsupported", async () => {
  const cases: Record<string, string> = {
    "an extra statement": tpl(cb("A", 'this.resolveNode("B").rawValue = "0"; app.alert("x");'), cb("B")),
    "a sibling that is not a checkbox": tpl(cb("A", 'this.resolveNode("T").rawValue = "0";'), '<field name="T"><ui><textEdit/></ui></field>'),
    "a sibling whose off value is not 0": tpl(cb("A", 'this.resolveNode("B").rawValue = "0";'), cb("B", "", "2")),
    "a sibling that does not exist": tpl(cb("A", 'this.resolveNode("Z").rawValue = "0";')),
    "setting the sibling on": tpl(cb("A", 'this.resolveNode("B").rawValue = "1";'), cb("B")),
  };
  for (const [why, xml] of Object.entries(cases)) assert.equal((await clickRule(xml, "A")).status, "unsupported", why);
});

const ORIGINAL = new Uint8Array(readFileSync("fixtures/imm5645/imm5645e.pdf"));
const VALUES = JSON.parse(readFileSync("fixtures/imm5645/synthetic_values.json", "utf8")) as Record<string, string>;

test("every input field of IMM 5645 has a data path (unnamed wrapper subforms are seen through)", () => {
  assert.deepEqual(model.fields.filter((f) => f.role === "input" && !f.dataPath).map((f) => f.somPath), []);
});

test("fictional answers pass the rules and are written into IRCC's own PDF (datasets read back)", async () => {
  assert.deepEqual(evaluate(model, VALUES, { now }).issues, []);
  const out = await prepareXfa(ORIGINAL, model, VALUES, { now });
  assert.equal(out.filename, "imm5645-filled-2026-12-01.pdf");
  assert.ok(ORIGINAL.every((b, i) => out.pdf[i] === b), "original bytes are an untouched prefix");
  assert.ok(out.checks.every((c) => c.ok), JSON.stringify(out.checks.filter((c) => !c.ok)));
  assert.equal(out.checks.filter((c) => c.name.startsWith("datasets ")).length, Object.keys(VALUES).length);
});

// IMM 5645 is a static XFA form: it carries an AcroForm copy of its fields, so non-Adobe viewers
// show the page (no "Please wait…") but read the AcroForm values, which the writer does not touch.
// pdf.js therefore cannot be the independent check here; Adobe Reader is (docs/adobe-check.md).
test("IMM 5645 is static XFA: pdf.js does not render it from the XFA data", async () => {
  const checks = await renderCheck(ORIGINAL, {});
  assert.equal(checks[0].name, "pdf.js renders it as XFA");
  assert.equal(checks[0].ok, false);
});
