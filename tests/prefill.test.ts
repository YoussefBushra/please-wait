// Task K.14: shared answers between forms (necropolis-kit K9).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { applyPrefill, checkShared, compileShared, type SharedFile } from "../core/prefill.ts";
import { parseModel, type InteractionModel } from "../core/schema.ts";
import { prepareXfa } from "../plugins/xfa/src/prepare.ts";
import { readAnswers } from "../plugins/xfa/src/read-answers.ts";
import { VALUES as V5257 } from "./helpers/imm-values.ts";

const load = (p: string) => parseModel(JSON.parse(readFileSync(p, "utf8")) as InteractionModel);
const M5257 = "fixtures/imm5257/interaction_model.json";
const M5645 = "fixtures/imm5645/interaction_model.json";
const src = load(M5257);
const tgt = load(M5645);
const P1 = "form1.Page1.PersonalDetails.";
const A = "IMM_5645.page1.SectionA.Applicant.";
const cap = (m: InteractionModel, p: string) => ({ somPath: p, caption: m.fields.find((f) => f.somPath === p)!.caption });
const label = (m: InteractionModel, p: string, v: string) => m.fields.find((f) => f.somPath === p)!.options!.find((o) => o.value === v)!.label;

function file(): SharedFile {
  return {
    source: { form: "IMM 5257 E", version: "01-11-2026", model: M5257, templateSha256: src.form.templateSha256 },
    target: { form: "IMM 5645 E", version: "01-01-2021", model: M5645, templateSha256: tgt.form.templateSha256 },
    proposedBy: "test",
    reviewed: { by: "tester", at: "2026-12-01" },
    pairs: [
      { id: "dob", target: cap(tgt, A + "AppDOB"), from: ["DOBYear", "DOBMonth", "DOBDay"].map((n) => cap(src, P1 + n)), transform: { kind: "dateParts" }, why: "date of birth" },
      { id: "cob", target: cap(tgt, A + "AppCOB"), from: [cap(src, P1 + "PlaceBirthCountry")], transform: { kind: "optionLabel" }, why: "country of birth as text" },
      {
        id: "marital", target: cap(tgt, A + "ChildMStatus"), from: [cap(src, "form1.Page1.MaritalStatus.SectionA.MaritalStatus")], why: "same statuses",
        transform: { kind: "values", values: [{ from: "02", fromLabel: label(src, "form1.Page1.MaritalStatus.SectionA.MaritalStatus", "02"), to: "7", toLabel: label(tgt, A + "ChildMStatus", "7") }] },
      },
    ],
    notMapped: [{ target: cap(tgt, A + "AppName"), why: "one name field against family and given names" }],
  };
}

test("checkShared accepts a file whose citations match both models", () => {
  assert.deepEqual(checkShared(file(), src, tgt), []);
});

test("checkShared rejects a changed caption, an unknown option label, a non-input target, a wrong hash", () => {
  const bad = (mut: (f: SharedFile) => void, re: RegExp) => {
    const f = file(); mut(f);
    const errs = checkShared(f, src, tgt);
    assert.ok(errs.some((e) => re.test(e)), errs.join("\n") || "no errors");
  };
  bad((f) => { f.pairs[0].target.caption = "Birthday"; }, /caption of .*AppDOB/);
  bad((f) => { (f.pairs[2].transform as { values: { toLabel: string }[] }).values[0].toLabel = "Unmarried"; }, /target option 7 "Unmarried"/);
  bad((f) => { f.pairs[0].target = cap(tgt, "IMM_5645.page1.SectionA.SectionAsignature"); }, /not an input field/);
  bad((f) => { f.source.templateSha256 = "0".repeat(64); }, /source.templateSha256/);
  bad((f) => { f.pairs[0].from.pop(); }, /dateParts needs 3/);
  bad((f) => { f.pairs[1].target = cap(tgt, A + "AppDOB"); }, /appears twice|optionLabel needs a text target/);
  bad((f) => { f.notMapped.push({ target: f.pairs[0].target, why: "x" }); }, /also a pair target/);
});

test("compileShared returns nothing while unsigned", () => {
  assert.equal(compileShared({ ...file(), reviewed: null }, "x.json", src), null);
  const p = compileShared(file(), "x.json", src)!;
  assert.equal(p.reviewedBy, "tester");
  assert.deepEqual(p.pairs[0].from, ["form1/Page1/PersonalDetails/DOBYear", "form1/Page1/PersonalDetails/DOBMonth", "form1/Page1/PersonalDetails/DOBDay"]);
  assert.equal(p.pairs[1].transform.kind, "values"); // optionLabel compiled to a table, no captions shipped
});

test("applyPrefill copies matches and reports the rest, never guessing", () => {
  const p = compileShared(file(), "x.json", src)!;
  const d = (n: string) => `form1/Page1/PersonalDetails/${n}`;
  const ms = "form1/Page1/MaritalStatus/SectionA/MaritalStatus";
  const ok = applyPrefill(p, { [d("DOBYear")]: "1990", [d("DOBMonth")]: "04", [d("DOBDay")]: "12", [d("PlaceBirthCountry")]: "252", [ms]: "02" }, tgt);
  assert.deepEqual(ok.values, { [A + "AppDOB"]: "1990-04-12", [A + "AppCOB"]: "Afghanistan", [A + "ChildMStatus"]: "7" });
  assert.deepEqual(ok.notCopied, []);
  const no = applyPrefill(p, { [d("DOBYear")]: "1990", [d("DOBMonth")]: "**", [d("DOBDay")]: "12", [ms]: "01" }, tgt);
  assert.deepEqual(no.values, {});
  assert.deepEqual(no.notCopied, [{ target: A + "AppDOB", why: "bad-date" }, { target: A + "ChildMStatus", why: "no-match" }]);
});

test("parseModel rejects a prefill that targets a field the model does not have", () => {
  const p = compileShared(file(), "x.json", src)!;
  p.pairs[0].target = "IMM_5645.page1.Nope";
  assert.throws(() => parseModel({ ...tgt, prefill: [p] }), /prefill\[0\]\.pairs\[0\]\.target/);
});

const NOW = new Date(2026, 11, 1, 12);
test("readAnswers reads a filled IMM 5257 and rejects IMM 5645 itself", async () => {
  const filled = await prepareXfa(new Uint8Array(readFileSync("fixtures/imm5257/imm5257e.pdf")), src, V5257, { now: NOW });
  const p = compileShared(file(), "x.json", src)!;
  const read = await readAnswers(filled.pdf, p);
  assert.equal(read["form1/Page1/PersonalDetails/DOBYear"], V5257[P1 + "DOBYear"]);
  assert.equal(read["form1/Page1/PersonalDetails/PlaceBirthCountry"], V5257[P1 + "PlaceBirthCountry"]);
  await assert.rejects(readAnswers(new Uint8Array(readFileSync("fixtures/imm5645/imm5645e.pdf")), p), (e: Error & { code?: string }) => e.code === "form-mismatch");
  await assert.rejects(readAnswers(new TextEncoder().encode("not a pdf"), p), (e: Error & { code?: string }) => e.code === "form-mismatch");
});

const SHARED = "plugins/xfa/shared/imm5257-to-imm5645.json";
test("the committed pairs file passes checkShared, and an unsigned file puts nothing in the model", { skip: !existsSync(SHARED) }, () => {
  const f = JSON.parse(readFileSync(SHARED, "utf8")) as SharedFile;
  assert.deepEqual(checkShared(f, src, tgt), []);
  const signed = compileShared(f, SHARED, src);
  assert.equal(tgt.prefill?.length ?? 0, signed ? 1 : 0, "the committed IMM 5645 model matches the file's sign-off state");
});

test("map --shared stops on a bad citation", () => {
  const dir = mkdtempSync(join(tmpdir(), "shared-"));
  const f = file(); f.pairs[0].target.caption = "Birthday";
  writeFileSync(join(dir, "bad.json"), JSON.stringify(f));
  assert.throws(() => execFileSync("node", [
    "plugins/xfa/cli/map.ts", "fixtures/imm5645/imm5645e.pdf", join(dir, "m.json"), "--form-name", "IMM 5645 E", "--version", "01-01-2021",
    "--scope", "IMM_5645.page1", "--reviewed", "none", "--steps", "plugins/xfa/forms/imm5645/steps.json", "--shared", join(dir, "bad.json"),
  ], { stdio: "pipe" }), /caption of .*AppDOB/);
});
