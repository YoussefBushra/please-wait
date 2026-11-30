// Task 3.7: R4.4. Each incremental fill adds one revision whose xref lies past the previous file.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fillXfa } from "../plugins/xfa/src/fill.ts";
import { PdfDocument } from "../plugins/xfa/src/pdf/document.ts";
import { minimalXfaPdf } from "./helpers/minimal-xfa.ts";

async function check(original: Uint8Array, v1: Record<string, string>, v2: Record<string, string>) {
  const r0 = (await PdfDocument.load(original)).revisions();
  const once = await fillXfa(original, v1);
  const twice = await fillXfa(once, v2);
  const r1 = (await PdfDocument.load(once)).revisions();
  const r2 = (await PdfDocument.load(twice)).revisions();
  assert.equal(r1.length, r0.length + 1);
  assert.equal(r2.length, r0.length + 2);
  assert.deepEqual(r2.slice(0, r0.length), r0, "original revisions are kept as they were");
  assert.ok(r2[r0.length] >= original.length, "first update's xref is past the original file");
  assert.ok(r2[r0.length + 1] >= once.length, "second update's xref is past the first filled file");
  for (let i = 1; i < r2.length; i++) assert.ok(r2[i] > r2[i - 1], "offsets increase");
}

test("minimal form: two fills give two new revisions past each previous length", async () => {
  await check(minimalXfaPdf(), { "form1/Applicant/FamilyName": "A" }, { "form1/Applicant/GivenName": "B" });
});

test("IMM 5257: two fills give two new revisions past each previous length", async () => {
  await check(new Uint8Array(readFileSync("fixtures/imm5257/imm5257e.pdf")),
    { "form1/Page1/PersonalDetails/Name/FamilyName": "FICTIONAL" },
    { "form1/Page1/PersonalDetails/Name/GivenName": "ANNA" });
});
