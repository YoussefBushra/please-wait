// XFDL plugin (necropolis-kit K3), on the synthetic form written from the W3C XFDL 4.0 Note.
// The first test is the one tools/summon-plugin.ts generated; it now runs on the fixture.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { evaluate } from "../core/rule-engine.ts";
import { parseModel, type InteractionModel } from "../core/schema.ts";
import { forAll } from "../core/test-harness.ts";
import { inspect } from "../plugins/xfdl/src/inspect.ts";
import { mapXfdl, templateRegex } from "../plugins/xfdl/src/map.ts";
import { prepareXfdl } from "../plugins/xfdl/src/prepare.ts";
import { readXfdl } from "../plugins/xfdl/src/reader.ts";
import { verifyXfdl } from "../plugins/xfdl/src/verify.ts";

const FORM = new Uint8Array(readFileSync("fixtures/xfdl/equipment-loan.xfdl"));
const opts = { scope: [], formName: "Equipment Loan Request (synthetic)", version: "1", now: "2026-11-30T00:00:00.000Z" };
const model = parseModel(await mapXfdl(FORM, opts));
const now = { now: new Date(2026, 10, 30, 12) };
const rule = (path: string, ev: string) => model.rules.find((r) => r.somPath === `PAGE1.${path}` && r.eventOrElement === ev);
const VALID = {
  "PAGE1.LAST_NAME": "FICTIONAL", "PAGE1.FIRST_NAME": "Anna", "PAGE1.BADGE": "AB-123456",
  "PAGE1.SITE": "SITE_SOUTH", "PAGE1.QUANTITY": "3", "PAGE1.START": "2026-12-01",
  "PAGE1.group:priority": "PRIORITY_URGENT", "PAGE1.AGREE": "on", "PAGE1.DEPOSIT": "50",
};

test("xfdl: inspect returns an inventory", async () => {
  const report = await inspect(FORM);
  assert.equal(typeof report, "object");
  assert.equal(report.version, "4.1.0");
  assert.equal(report.items.field, 9);
  assert.equal(report.computes, 3);
  assert.equal(report.signatures, 1);
});

test("map: fields, options from cells, radio group, check, derived compute and signature", () => {
  const f = (p: string) => model.fields.find((x) => x.somPath === p)!;
  assert.equal(f("PAGE1.LAST_NAME").required, true);
  assert.equal(f("PAGE1.LAST_NAME").maxChars, 40);
  assert.deepEqual(f("PAGE1.SITE").options, [
    { value: "SITE_NORTH", label: "North depot" }, { value: "SITE_SOUTH", label: "South depot" }, { value: "SITE_ANNEX", label: "Annex" }]);
  assert.deepEqual(f("PAGE1.group:priority").options!.map((o) => o.value), ["PRIORITY_NORMAL", "PRIORITY_URGENT"]);
  assert.equal(f("PAGE1.AGREE").uiType, "checkButton");
  assert.equal(f("PAGE1.TOTAL").role, "derived");
  assert.equal(f("PAGE1.SIGN").uiType, "signature");
  assert.ok(!model.fields.some((x) => x.somPath === "PAGE1.TITLE" || x.somPath.startsWith("PAGE1.SITE_")));
  assert.deepEqual(model.sections.map((s) => s.title), ["Equipment Loan Request (synthetic sample)"]);
});

test("map: each design §4 row on the fixture", () => {
  assert.equal(rule("LAST_NAME", "format:mandatory")?.implementation?.kind, "required");
  assert.equal(rule("LAST_NAME", "format:mandatory")?.message, "Enter your last name (up to 40 characters).");
  assert.equal(rule("LAST_NAME", "format:length")?.status, "supported");
  assert.equal(rule("QUANTITY", "format:range")?.implementation?.kind, "range");
  assert.equal(rule("QUANTITY", "format:type:integer")?.status, "supported");
  assert.equal(rule("PHONE", "format:template")?.status, "supported");
  assert.equal(rule("START", "format:type:date")?.status, "unsupported");
  assert.equal(rule("NOTES", "format:compute")?.status, "unsupported");
  assert.equal(rule("TOTAL", "compute")?.status, "unsupported");
  assert.equal(rule("SIGN", "signature")?.status, "unsupported");
  for (const r of model.rules) {
    assert.match(r.scriptHash, /^[0-9a-f]{64}$/);
    if (r.status !== "supported") assert.ok(r.reason, r.id);
    assert.ok(r.provenance.excerpt, r.id);
  }
});

test("template wildcards: ? * # % @ !", () => {
  const re = (t: string) => new RegExp(`^${templateRegex(t)}$`);
  assert.ok(re("@@-######").test("AB-123456"));
  assert.ok(!re("@@-######").test("A1-123456"));
  assert.ok(re("%.?").test("123.x") && re("!*").test("abc 9"));
  assert.ok(re("a.b").test("a.b") && !re("a.b").test("axb"));
});

test("engine runs the translated XFDL rules", () => {
  const codes = (v: Record<string, string>) => evaluate(model, { ...VALID, ...v }, now).issues.map((i) => `${i.somPath}:${i.code}`);
  assert.deepEqual(codes({}), []);
  assert.ok(codes({ "PAGE1.LAST_NAME": "" }).includes("PAGE1.LAST_NAME:required"));
  assert.ok(codes({ "PAGE1.BADGE": "A1-12" }).includes("PAGE1.BADGE:pattern"));
  assert.ok(codes({ "PAGE1.QUANTITY": "11" }).includes("PAGE1.QUANTITY:range"));
  assert.ok(codes({ "PAGE1.QUANTITY": "two" }).includes("PAGE1.QUANTITY:pattern"));
  assert.ok(codes({ "PAGE1.PHONE": "613-555-0100" }).length === 0);
  assert.ok(codes({ "PAGE1.PHONE": "6135550100" }).includes("PAGE1.PHONE:pattern"));
});

test("prepare: only <value> elements change; formatting applied; radios and checks on/off", async () => {
  const out = await prepareXfdl(FORM, model, VALID, now);
  assert.equal(out.filename, "equipment-loan-request-synthetic-filled-2026-11-30.xfdl");
  assert.ok(out.checks.every((c) => c.ok), JSON.stringify(out.checks.filter((c) => !c.ok)));
  const items = new Map(readXfdl(out.bytes).pages[0].items.map((i) => [i.sid, i.value]));
  assert.equal(items.get("FIRST_NAME"), "ANNA"); // upper_case applied
  assert.equal(items.get("DEPOSIT"), "$50.00"); // dollar default two decimals + add_ds
  assert.equal(items.get("SITE"), "SITE_SOUTH"); // popup stores the cell sid
  assert.equal(items.get("PRIORITY_URGENT"), "on");
  assert.equal(items.get("PRIORITY_NORMAL"), "off");
  assert.equal(items.get("AGREE"), "on");
  // Bytes outside the items written are identical.
  const text = new TextDecoder().decode(out.bytes);
  const orig = new TextDecoder().decode(FORM);
  assert.equal(text.slice(0, text.indexOf("<page")), orig.slice(0, orig.indexOf("<page")));
  assert.equal(text.slice(text.lastIndexOf("</page>")), orig.slice(orig.lastIndexOf("</page>")));
  assert.ok(text.includes('<compute>DEPOSIT.value / QUANTITY.value</compute>'));
});

test("prepare: fails closed", async () => {
  const rejects = (v: Record<string, string>, code: string, form = FORM) =>
    assert.rejects(prepareXfdl(form, model, v, now), (e: Error & { code?: string }) => e.code === code, code);
  await rejects({ ...VALID, "PAGE1.NOPE": "x" }, "unknown-field");
  await rejects({ ...VALID, "PAGE1.TOTAL": "1" }, "derived-field");
  await rejects({ ...VALID, "PAGE1.LAST_NAME": "" }, "invalid-values");
  await rejects({ ...VALID, "PAGE1.SITE": "SITE_MOON" }, "value");
  await rejects({ ...VALID, "PAGE1.PHONE": "613-555-0100\u0001" }, "invalid-values");
  const other = FORM.slice(); other[other.length - 2] ^= 1;
  await rejects(VALID, "form-mismatch", other);
});

test("prepare escapes markup and verify catches a change outside <value>", async () => {
  const v = { ...VALID, "PAGE1.LAST_NAME": "O'NEIL & <SONS>" };
  const out = await prepareXfdl(FORM, model, v, now);
  assert.equal(readXfdl(out.bytes).pages[0].items.find((i) => i.sid === "LAST_NAME")!.value, "O'NEIL & <SONS>");
  const tampered = new TextEncoder().encode(new TextDecoder().decode(out.bytes).replace("Pick-up site", "Pick-up spot"));
  const checks = await verifyXfdl(FORM, tampered, { "PAGE1.LAST_NAME": "O'NEIL & <SONS>" });
  assert.ok(checks.some((c) => !c.ok && /only <value>/.test(c.name)));
});

test("property: random valid answers always produce a file that verifies × 60", async () => {
  const names = ["A", "Zoë", "O'Neil", "x & y", "<tag>", "  padded  ", "ÉLODIE"];
  await forAll("xfdl-prepare", 60, async (g) => {
    const v: Record<string, string> = {
      ...VALID,
      "PAGE1.LAST_NAME": g.pick(names) + g.string("abc", 0, 5),
      "PAGE1.FIRST_NAME": g.pick(names),
      "PAGE1.QUANTITY": String(1 + g.int(10)),
      "PAGE1.SITE": g.pick(["SITE_NORTH", "SITE_SOUTH", "SITE_ANNEX"]),
      "PAGE1.group:priority": g.pick(["PRIORITY_NORMAL", "PRIORITY_URGENT"]),
      "PAGE1.AGREE": g.pick(["on", "off"]),
      "PAGE1.DEPOSIT": g.pick(["", "0", "12.5", String(g.int(100000))]),
    };
    const out = await prepareXfdl(FORM, model, v, now);
    assert.ok(out.checks.every((c) => c.ok));
  });
});

test("the committed XFDL model is current", async () => {
  const committed = parseModel(JSON.parse(readFileSync("fixtures/xfdl/interaction_model.json", "utf8")) as InteractionModel);
  assert.deepEqual(JSON.parse(JSON.stringify(committed)), JSON.parse(JSON.stringify(await mapXfdl(FORM, opts))));
});
