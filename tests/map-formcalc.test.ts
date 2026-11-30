// Task 2.8: the form's FormCalc scripts (page 5 barcode copies) are unsupported with a reason.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseXml } from "../plugins/xfa/src/datasets.ts";
import { classifyFormCalc, mapSources } from "../plugins/xfa/src/map/sources.ts";

const TEMPLATE = readFileSync("out/inspect/packet_template.xml", "utf8");
const formcalc = Array.from(parseXml(TEMPLATE).getElementsByTagName("script")).filter((s) => s.getAttribute("contentType") === null);

test("the template has exactly 5 FormCalc scripts; each copies a barcode field and is unsupported", () => {
  assert.equal(formcalc.length, 5);
  for (const s of formcalc) {
    const c = classifyFormCalc(s.textContent ?? "");
    assert.equal(c.kind, "unsupported");
    assert.match(c.reason, /^FormCalc calculate copying Barcodes\.PaperFormsBarcode[1-5]; /);
  }
  assert.match(classifyFormCalc("$ = a + b").reason, /^FormCalc script;/);
});

test("mapping page 5 fails closed: its five same-named bound TextField1 fields cannot be told apart", async () => {
  await assert.rejects(mapSources(TEMPLATE, ["form1.Page5"]), /duplicate-named bound field form1\.Page5\.TextField1/);
});

test("page 1 has no FormCalc", async () => {
  const r = await mapSources(TEMPLATE, ["form1.Page1"]);
  assert.equal(r.rules.filter((x) => x.provenance.language === "formcalc").length, 0);
});
