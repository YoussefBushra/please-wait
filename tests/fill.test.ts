import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { getDatasetValue } from "../plugins/xfa/src/datasets.ts";
import { fillXfa } from "../plugins/xfa/src/fill.ts";
import { PdfDocument } from "../plugins/xfa/src/pdf/document.ts";
import { renderCheck } from "../plugins/xfa/src/render-check.ts";
import { verifyFill } from "../plugins/xfa/src/verify.ts";
import { findPacket, packetText } from "../plugins/xfa/src/xfa.ts";
import { minimalXfaPdf } from "./helpers/minimal-xfa.ts";

const allOk = (checks: { name: string; ok: boolean; detail: string }[]) =>
  assert.deepEqual(checks.filter((c) => !c.ok), [], "failed checks");

async function readValue(pdf: Uint8Array, path: string) {
  const doc = await PdfDocument.load(pdf);
  return getDatasetValue(await packetText(doc, await findPacket(doc, "datasets")), path);
}

test("minimal form (classic xref, unencrypted): fill, verify, refill", async () => {
  const original = minimalXfaPdf();
  const values = { "form1/Applicant/FamilyName": "NEFERTARI & <SONS>", "form1/Applicant/GivenName": "" };
  const filled = await fillXfa(original, values);
  allOk(await verifyFill(original, filled, values));
  const again = await fillXfa(filled, { "form1/Applicant/GivenName": "MERIT" });
  allOk(await verifyFill(filled, again, { "form1/Applicant/GivenName": "MERIT" }));
  assert.equal(await readValue(again, "form1/Applicant/FamilyName"), "NEFERTARI & <SONS>");
});

test("fails closed on unknown paths, non-leaf paths and unstorable characters", async () => {
  const pdf = minimalXfaPdf();
  await assert.rejects(fillXfa(pdf, { "form1/Applicant/Nope": "x" }), { code: "path" });
  await assert.rejects(fillXfa(pdf, { "form1/Applicant": "x" }), { code: "path" });
  await assert.rejects(fillXfa(pdf, { "form1/Applicant/FamilyName": "bad\u0001" }), { code: "value" });
});

const FORM = "fixtures/imm5257/imm5257e.pdf";
const VALUES = JSON.parse(readFileSync("fixtures/imm5257/synthetic_values.json", "utf8"));

test("IMM 5257 (AESV2, xref streams, UR3): fill keeps the signature range and renders in pdf.js", async () => {
  const original = new Uint8Array(readFileSync(FORM));
  const filled = await fillXfa(original, VALUES);
  allOk(await verifyFill(original, filled, VALUES));
  allOk(await renderCheck(filled, VALUES));
});

test("IMM 5257: the blank form does not pass the render check (negative control)", async () => {
  const checks = await renderCheck(new Uint8Array(readFileSync(FORM)), VALUES);
  assert.ok(checks.some((c) => !c.ok));
});

test("IMM 5257: a second fill on top of the first keeps both revisions valid", async () => {
  const original = new Uint8Array(readFileSync(FORM));
  const first = await fillXfa(original, VALUES);
  const second = await fillXfa(first, { "form1/Page1/PersonalDetails/Name/GivenName": "MERYT" });
  allOk(await verifyFill(original, second, { ...VALUES, "form1/Page1/PersonalDetails/Name/GivenName": "MERYT" }));
});

test("indexed data paths write the n-th same-named node only", async () => {
  const { setDatasetValues } = await import("../plugins/xfa/src/datasets.ts");
  const xml = '<xfa:datasets xmlns:xfa="http://www.xfa.org/schema/xfa-data/1.0/"><xfa:data><f><T/><T/><T/></f></xfa:data></xfa:datasets>';
  const out = setDatasetValues(xml, { "f/T[1]": "B", "f/T": "A" });
  assert.equal(getDatasetValue(out, "f/T[0]"), "A");
  assert.equal(getDatasetValue(out, "f/T[1]"), "B");
  assert.equal(getDatasetValue(out, "f/T[2]"), "");
  assert.throws(() => getDatasetValue(out, "f/T[3]"), /not found/);
});
