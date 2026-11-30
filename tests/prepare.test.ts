// Task 1.10: prepareXfa, the browser-side export.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseModel, type InteractionModel } from "../core/schema.ts";
import { prepareXfa } from "../plugins/xfa/src/prepare.ts";
import { renderCheck } from "../plugins/xfa/src/render-check.ts";

const ORIGINAL = new Uint8Array(readFileSync("fixtures/imm5257/imm5257e.pdf"));
const model = parseModel(JSON.parse(readFileSync("fixtures/imm5257/interaction_model.json", "utf8")) as InteractionModel);
const VALUES = JSON.parse(readFileSync("fixtures/imm5257/synthetic_page1.json", "utf8")) as Record<string, string>;
const NOW = new Date(2026, 10, 23, 12, 0, 0); // local time, 23 Nov 2026
const FAMILY = "form1.Page1.PersonalDetails.Name.FamilyName";

const rejects = (p: Promise<unknown>, code: string) =>
  assert.rejects(p, (e: Error & { code?: string }) => e.code === code, `expected ${code}`);

test("filename is imm5257-filled-YYYY-MM-DD.pdf in local time", async () => {
  const out = await prepareXfa(ORIGINAL, model, VALUES, { now: NOW });
  assert.equal(out.filename, "imm5257-filled-2026-11-23.pdf");
});

test("original bytes are an untouched prefix and every check passes (P8.2)", async () => {
  const out = await prepareXfa(ORIGINAL, model, VALUES, { now: NOW });
  assert.ok(out.pdf.length > ORIGINAL.length);
  assert.ok(ORIGINAL.every((b, i) => out.pdf[i] === b));
  assert.ok(out.checks.length > 0 && out.checks.every((c) => c.ok), JSON.stringify(out.checks.filter((c) => !c.ok)));
});

test("pdf.js shows every value written, Yes/No groups included", async () => {
  const out = await prepareXfa(ORIGINAL, model, VALUES, { now: NOW });
  // Every answered page-1 field, including the Yes/No groups.
  const want: Record<string, string> = {};
  for (const [k, v] of Object.entries(VALUES)) want[model.fields.find((f) => f.somPath === k)!.dataPath] = v;
  const checks = await renderCheck(out.pdf, want);
  assert.ok(checks.every((c) => c.ok), JSON.stringify(checks.filter((c) => !c.ok)));
});

test("wrong PDF hash → form-mismatch", async () => {
  const other = ORIGINAL.slice();
  other[other.length - 1] ^= 1;
  await rejects(prepareXfa(other, model, VALUES, { now: NOW }), "form-mismatch");
});

test("unknown key → throws", async () => {
  await rejects(prepareXfa(ORIGINAL, model, { ...VALUES, "form1.Page1.Nope": "x" }, { now: NOW }), "unknown-field");
});

test("derived field cannot be written", async () => {
  const derived = model.fields.find((f) => f.role === "derived")!;
  await rejects(prepareXfa(ORIGINAL, model, { ...VALUES, [derived.somPath]: "x" }, { now: NOW }), "derived-field");
});

test("a remaining error issue → throws", async () => {
  const { [FAMILY]: _, ...missing } = VALUES;
  await rejects(prepareXfa(ORIGINAL, model, missing, { now: NOW }), "invalid-values");
});

test("characters XML cannot hold are rejected, & and < are escaped (R8.3)", async () => {
  // The "Other" status text accepts & and < under the form's own Open Text rule (status 06).
  const P = "form1.Page1.PersonalDetails.CurrentCOR.Row2.";
  const other = { ...VALUES, [P + "Status"]: "06" };
  await assert.rejects(prepareXfa(ORIGINAL, model, { ...other, [P + "Other"]: "A\u0001B" }, { now: NOW }));
  const out = await prepareXfa(ORIGINAL, model, { ...other, [P + "Other"]: "NEFERTARI & <SONS>" }, { now: NOW });
  assert.ok(out.checks.every((c) => c.ok));
  assert.ok(out.checks.some((c) => c.name.endsWith("/Other") && c.detail === JSON.stringify("NEFERTARI & <SONS>")));
});

test("no network during export (P8.1)", async () => {
  const g = globalThis as Record<string, unknown>;
  const saved = { fetch: g.fetch, xhr: g.XMLHttpRequest };
  let calls = 0;
  g.fetch = () => { calls++; throw new Error("network"); };
  g.XMLHttpRequest = function () { calls++; throw new Error("network"); };
  try {
    await prepareXfa(ORIGINAL, model, VALUES, { now: NOW });
  } finally {
    g.fetch = saved.fetch;
    g.XMLHttpRequest = saved.xhr;
  }
  assert.equal(calls, 0);
});

// X.3: export follows the engine: disabled answers are dropped, split dates are written.
test("with the validateForm rules active: alias names dropped when No, COR date parts written", async () => {
  const active = structuredClone(model);
  for (const r of active.rules) if (r.id.startsWith("validateForm#")) { r.status = "supported"; delete r.reason; }
  const P = "form1.Page1.PersonalDetails.";
  const v = {
    ...VALUES,
    [P + "AliasName.AliasFamilyName"]: "FICTIONAL",
    [P + "CurrentCOR.Row2.FromDate"]: "2020-03-04", // overrides the fixture
    [P + "CurrentCOR.Row2.ToDate"]: "2030-01-02",
  };
  const out = await prepareXfa(ORIGINAL, active, v, { now: NOW });
  const { PdfDocument } = await import("../plugins/xfa/src/pdf/document.ts");
  const { findPacket, packetText } = await import("../plugins/xfa/src/xfa.ts");
  const { getDatasetValue } = await import("../plugins/xfa/src/datasets.ts");
  const doc = await PdfDocument.load(out.pdf);
  const xml = await packetText(doc, await findPacket(doc, "datasets"));
  assert.equal(getDatasetValue(xml, "form1/Page1/PersonalDetails/AliasName/AliasFamilyName"), "");
  assert.equal(getDatasetValue(xml, "form1/Page1/PersonalDetails/CORDates/FromYr"), "2020");
  assert.equal(getDatasetValue(xml, "form1/Page1/PersonalDetails/CORDates/FromMM"), "03");
  assert.equal(getDatasetValue(xml, "form1/Page1/PersonalDetails/CORDates/ToDD"), "02");
  assert.equal(getDatasetValue(xml, "form1/Page1/PersonalDetails/CurrentCOR/Row2/FromDate"), "2020-03-04");
});

test("negative control: render check notices a Yes/No group that was not written", async () => {
  const P = "form1.Page1.PersonalDetails.";
  const out = await prepareXfa(ORIGINAL, model, VALUES, { now: NOW });
  const checks = await renderCheck(out.pdf, { "form1/Page1/PersonalDetails/PCRIndicator": VALUES[P + "PCRIndicator"] === "N" ? "Y" : "N" });
  assert.ok(checks.some((c) => !c.ok));
});
