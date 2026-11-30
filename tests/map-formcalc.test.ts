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

test("page 5 maps: its five FormCalc calculates are unsupported rules on TextField1[0..4]", async () => {
  const r = await mapSources(TEMPLATE, ["form1.Page5"]);
  const fc = r.rules.filter((x) => x.provenance.language === "formcalc");
  assert.deepEqual(fc.map((x) => x.somPath).sort(), ["form1.Page5.TextField1", ...[1, 2, 3, 4].map((i) => `form1.Page5.TextField1[${i}]`)].sort());
  assert.ok(fc.every((x) => x.status === "unsupported" && /^FormCalc calculate copying/.test(x.reason ?? "")));
});

test("page 1 has no FormCalc", async () => {
  const r = await mapSources(TEMPLATE, ["form1.Page1"]);
  assert.equal(r.rules.filter((x) => x.provenance.language === "formcalc").length, 0);
});
