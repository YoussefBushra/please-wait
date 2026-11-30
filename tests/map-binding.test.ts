// Task 1.3: binding resolver tests.
// Verifies that template SOM paths are correctly converted to data slash-paths.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { getDatasetValue } from "../plugins/xfa/src/datasets.ts";
import { resolveDataPath } from "../plugins/xfa/src/map/binding.ts";
import { PdfDocument } from "../plugins/xfa/src/pdf/document.ts";
import { findPacket, packetText } from "../plugins/xfa/src/xfa.ts";

const TEMPLATE = readFileSync("out/inspect/packet_template.xml", "utf8");

// Age is inside ButtonsHeader which has bind match="none", so ButtonsHeader
// is transparent and Age lands directly under Page1.
test("ButtonsHeader.Age → form1/Page1/Age (match=none parent is transparent)", () => {
  assert.equal(
    resolveDataPath(TEMPLATE, "form1.Page1.ButtonsHeader.Age"),
    "form1/Page1/Age",
  );
});

// Fragment1 also has bind match="none".
test("Fragment1.PreviousCOR.Row2.Country → form1/Page1/PersonalDetails/PreviousCOR/Row2/Country", () => {
  assert.equal(
    resolveDataPath(TEMPLATE, "form1.Page1.PersonalDetails.Fragment1.PreviousCOR.Row2.Country"),
    "form1/Page1/PersonalDetails/PreviousCOR/Row2/Country",
  );
});

// exclGroup binding: the exclGroup name + child field name both appear in the path.
test("AliasNameIndicator exclGroup → …/AliasName/AliasNameIndicator/AliasNameIndicator", () => {
  const path = resolveDataPath(
    TEMPLATE,
    "form1.Page1.PersonalDetails.AliasName.AliasNameIndicator.AliasNameIndicator",
  );
  assert.ok(path !== null && path.includes("AliasName/AliasNameIndicator"), `got: ${path}`);
});

// Every resolved page-1 path should exist in the datasets packet.
test("resolved data paths round-trip through getDatasetValue on the real PDF", async () => {
  const pdf = new Uint8Array(readFileSync("fixtures/imm5257/imm5257e.pdf"));
  const doc = await PdfDocument.load(pdf);
  const xml = await packetText(doc, await findPacket(doc, "datasets"));

  const paths = [
    "form1.Page1.PersonalDetails.Name.FamilyName",
    "form1.Page1.PersonalDetails.Name.GivenName",
    "form1.Page1.PersonalDetails.DOBYear",
    "form1.Page1.PersonalDetails.DOBMonth",
    "form1.Page1.PersonalDetails.DOBDay",
    "form1.Page1.ButtonsHeader.Age",
  ];

  for (const somPath of paths) {
    const dataPath = resolveDataPath(TEMPLATE, somPath);
    assert.ok(dataPath !== null, `${somPath} resolved to null`);
    // Should not throw — path must exist in datasets
    const val = getDatasetValue(xml, dataPath);
    assert.ok(typeof val === "string", `${somPath} → ${dataPath}: not a string`);
  }
});

// Buttons with match="none" have no data path.
test("fields with match=none return null dataPath", () => {
  // ValidateButton is a field inside ButtonsHeader; it has match="none" itself
  // or its parent does — either way it shouldn't have a writable data path.
  // We test by checking that fields with no data presence return null.
  const result = resolveDataPath(TEMPLATE, "form1.Page1.ButtonsHeader.ValidateButton");
  assert.equal(result, null);
});

test("same-named siblings resolve by SOM index: Page5 TextField1[0..4]", async () => {
  const pdf = new Uint8Array(readFileSync("fixtures/imm5257/imm5257e.pdf"));
  const doc = await PdfDocument.load(pdf);
  const xml = await packetText(doc, await findPacket(doc, "datasets"));
  assert.equal(resolveDataPath(TEMPLATE, "form1.Page5.TextField1"), "form1/Page5/TextField1");
  for (let i = 1; i < 5; i++) {
    const p = resolveDataPath(TEMPLATE, `form1.Page5.TextField1[${i}]`);
    assert.equal(p, `form1/Page5/TextField1[${i}]`);
    assert.equal(typeof getDatasetValue(xml, p!), "string");
  }
  assert.equal(resolveDataPath(TEMPLATE, "form1.Page5.TextField1[5]"), null);
});
