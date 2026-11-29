// Task 1.6: source inventory and fallback translator, on the real template.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { childElements, parseXml } from "../plugins/xfa/src/datasets.ts";
import { assertCoverage, mapSources } from "../plugins/xfa/src/map/sources.ts";

const TEMPLATE = readFileSync("out/inspect/packet_template.xml", "utf8");
const SCOPE = ["form1.Page1"];
const result = await mapSources(TEMPLATE, SCOPE);

function page1() {
  const dom = parseXml(TEMPLATE);
  const form1 = childElements(dom.documentElement!).find((e) => e.getAttribute("name") === "form1")!;
  return childElements(form1).find((e) => e.getAttribute("name") === "Page1")!;
}

test("page 1 has 16 nullTest=error attributes, each a supported required rule", () => {
  const req = result.rules.filter((r) => r.provenance.sourceKind === "attribute" && r.eventOrElement === "validate@nullTest");
  const errors = req.filter((r) => r.severity === "error");
  assert.equal(errors.length, 16);
  for (const r of req) {
    assert.equal(r.status, "supported");
    assert.equal(r.ruleType, "required");
    assert.equal(r.implementation?.kind, "required");
    assert.equal(r.provenance.translationMethod, "deterministic");
  }
});

test("page 1 has 33 validate scripts: 13 inert, 20 unsupported rules", () => {
  const isValidate = (e: string) => e === "validate";
  const inert = result.inert.filter((i) => isValidate(i.eventOrElement));
  const rules = result.rules.filter((r) => isValidate(r.eventOrElement));
  const independent = Array.from(page1().getElementsByTagName("validate")).filter((v) =>
    childElements(v).some((c) => c.localName === "script"),
  ).length;
  assert.equal(independent, 33);
  assert.equal(inert.length + rules.length, 33);
  assert.equal(inert.length, 13);
  assert.equal(rules.length, 20);
  for (const r of rules) {
    assert.equal(r.status, "unsupported");
    assert.equal(r.reason, "no translator yet");
    assert.equal(r.implementation, null);
  }
});

test("every rule carries a 64-hex script hash and unique id", () => {
  for (const r of result.rules) {
    assert.match(r.scriptHash, /^[0-9a-f]{64}$/);
    assert.equal(r.provenance.scriptHash, r.scriptHash);
    assert.equal(r.provenance.sourceSomPath, r.somPath);
  }
  const ids = result.rules.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length);
});

test("every event script, calculate script and picture on page 1 is accounted for", () => {
  const scripts = Array.from(page1().getElementsByTagName("script")).length;
  const events = result.rules.concat([]).filter((r) => r.provenance.sourceKind === "script").length +
    result.inert.filter((i) => i.eventOrElement !== "picture" && !i.eventOrElement.startsWith("picture:")).length;
  assert.equal(events, scripts);
  const pictures = Array.from(page1().getElementsByTagName("picture")).length;
  const accounted =
    result.rules.filter((r) => r.provenance.sourceKind === "picture").length +
    result.inert.filter((i) => i.eventOrElement.startsWith("picture:")).length;
  assert.equal(accounted, pictures);
});

test("coverage assertion throws when a source is dropped, or duplicated", () => {
  assertCoverage(result.sources, result.rules, result.inert);
  assert.throws(() => assertCoverage(result.sources, result.rules.slice(1), result.inert), /unaccounted/);
  assert.throws(() => assertCoverage(result.sources, result.rules, result.inert.slice(1)), /unaccounted|missing/);
  assert.throws(() => assertCoverage(result.sources, [...result.rules, result.rules[0]], result.inert), /more than once|duplicate/);
});

test("mapping is deterministic", async () => {
  const again = await mapSources(TEMPLATE, SCOPE);
  assert.equal(JSON.stringify(again.rules), JSON.stringify(result.rules));
  assert.equal(JSON.stringify(again.inert), JSON.stringify(result.inert));
});

test("an unresolved bindItems becomes an unsupported 'dynamic list source' rule", () => {
  const r = result.rules.filter((x) => x.provenance.sourceKind === "bindItems");
  assert.ok(r.length >= 1);
  for (const x of r) {
    assert.equal(x.status, "unsupported");
    assert.equal(x.reason, "list has bindItems and non-blank static items");
  }
});
