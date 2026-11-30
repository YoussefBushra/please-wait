// Task 2.2: picture clauses: compile, match, format, and the engine/prepare wiring.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { compilePicture, dataValue, formatPicture, matchPicture } from "../core/picture.ts";
import { evaluate } from "../core/rule-engine.ts";
import { parseModel, type InteractionModel } from "../core/schema.ts";
import { getDatasetValue } from "../plugins/xfa/src/datasets.ts";
import { prepareXfa } from "../plugins/xfa/src/prepare.ts";
import { PdfDocument } from "../plugins/xfa/src/pdf/document.ts";
import { findPacket, packetText } from "../plugins/xfa/src/xfa.ts";

const num = compilePicture("num{99}")!;
const date = compilePicture("date{YYYY-MM-DD}")!;
const edit = compilePicture("date{YYYY-MM-DD}|date{YYYYMMDD}|date{YYYY/MM/DD}")!;

test("compile: the page-1 clauses; anything else is null", () => {
  assert.deepEqual(num, { kind: "num", width: 2 });
  assert.deepEqual(date, { kind: "date", pattern: "YYYY-MM-DD" });
  assert.equal(edit.kind, "alternatives");
  for (const bad of ["", "num{}", "num{zzz9}", "text{99999-9999}", "null{}", "date{DD-MM}", "date{YYYY-MM-DD", "currency{$9}", "num{99}|"]) {
    assert.equal(compilePicture(bad), null, bad);
  }
});

test("num{99}: 3 → 03, 12 stays, 123 and letters rejected, empty rejected", () => {
  assert.equal(matchPicture(num, "3"), "03");
  assert.equal(matchPicture(num, "12"), "12");
  assert.equal(matchPicture(num, "123"), null);
  assert.equal(matchPicture(num, "a1"), null);
  assert.equal(matchPicture(num, ""), null);
});

test("date edit picture accepts 2026/11/21 and 20261121 and normalises to 2026-11-21", () => {
  assert.equal(matchPicture(edit, "2026/11/21"), "2026-11-21");
  assert.equal(matchPicture(edit, "20261121"), "2026-11-21");
  assert.equal(matchPicture(edit, "2026-11-21"), "2026-11-21");
});

test("dates are checked against the calendar", () => {
  assert.equal(matchPicture(edit, "2026-02-30"), null);
  assert.equal(matchPicture(edit, "2026-02-29"), null);
  assert.equal(matchPicture(edit, "2024-02-29"), "2024-02-29");
  assert.equal(matchPicture(edit, "2026-13-01"), null);
  assert.equal(matchPicture(edit, "2026-00-10"), null);
  assert.equal(matchPicture(edit, "26-11-21"), null);
});

test("property: match(format(x)) = x over generated values", () => {
  let seed = 12345;
  const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n);
  for (let i = 0; i < 500; i++) {
    const n = String(rnd(100)).padStart(2, "0");
    assert.equal(matchPicture(num, formatPicture(num, n)), n);
    const y = 1000 + rnd(9000), m = 1 + rnd(12), d = 1 + rnd(28);
    const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    for (const clause of [date, ...(edit.kind === "alternatives" ? edit.clauses : [])]) {
      assert.equal(matchPicture(clause, formatPicture(clause, iso)), iso);
    }
  }
});

const model = parseModel(JSON.parse(readFileSync("fixtures/imm5257/interaction_model.json", "utf8")) as InteractionModel);
const opts = { now: new Date("2026-11-30T12:00:00Z") };
const MONTH = "form1.Page1.PersonalDetails.DOBMonth";
const FROM = "form1.Page1.PersonalDetails.CurrentCOR.Row2.FromDate";

test("model: page-1 picture sources are supported rules (none left 'no translator')", () => {
  const pics = model.rules.filter((r) => r.provenance.sourceKind === "picture");
  assert.equal(pics.length, 33);
  assert.ok(pics.every((r) => r.status === "supported" && r.implementation?.kind === "picture"));
});

test("engine: bad month is an issue; 1 is fine; blank is only the required rule's business", () => {
  const issues = (v: string) => evaluate(model, { [MONTH]: v }, opts).issues.filter((i) => i.somPath === MONTH);
  assert.equal(issues("1").length, 0);
  assert.equal(issues("123").some((i) => i.code === "picture"), true);
  assert.equal(issues("ab").some((i) => i.code === "picture"), true);
  assert.equal(issues("").every((i) => i.code === "required"), true);
});

test("engine: date typed as 20261121 passes the edit and data pictures; 2026-02-30 fails", () => {
  const issues = (v: string) => evaluate(model, { [FROM]: v }, opts).issues.filter((i) => i.somPath === FROM);
  assert.equal(issues("20261121").length, 0);
  assert.equal(issues("2026-02-30").some((i) => i.code === "picture"), true);
});

test("dataValue: pads the month, normalises the date", () => {
  const rules = (p: string) => model.rules.filter((r) => r.somPath === p && r.implementation?.kind === "picture");
  assert.equal(dataValue(rules(MONTH), "1"), "01");
  assert.equal(dataValue(rules(FROM), "20261121"), "2026-11-21");
  assert.equal(dataValue(rules(MONTH), "x"), "x"); // not convertible: stored as entered
});

test("prepare writes the padded month into the datasets", async () => {
  const original = new Uint8Array(readFileSync("fixtures/imm5257/imm5257e.pdf"));
  const values = JSON.parse(readFileSync("fixtures/imm5257/synthetic_page1.json", "utf8")) as Record<string, string>;
  const out = await prepareXfa(original, model, { ...values, [MONTH]: "1" }, { now: opts.now });
  const doc = await PdfDocument.load(out.pdf);
  const xml = await packetText(doc, await findPacket(doc, "datasets"));
  assert.equal(getDatasetValue(xml, "form1/Page1/PersonalDetails/DOBMonth"), "01");
});
