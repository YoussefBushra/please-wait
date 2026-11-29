// Task 1.4: page-1 field table, built from the real template.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { childElements, parseXml } from "../plugins/xfa/src/datasets.ts";
import { extractFields } from "../plugins/xfa/src/map/fields.ts";

const TEMPLATE = readFileSync("out/inspect/packet_template.xml", "utf8");
const fields = await extractFields(TEMPLATE, ["form1.Page1"]);
const bySom = (s: string) => {
  const f = fields.find((x) => x.somPath === s);
  assert.ok(f, `missing ${s}`);
  return f;
};

test("FamilyName: caption without the leading *, required, maxChars 100", () => {
  const f = bySom("form1.Page1.PersonalDetails.Name.FamilyName");
  assert.ok(f.caption.startsWith("Family name (as shown on your passport"), f.caption);
  assert.equal(f.required, true);
  assert.equal(f.maxChars, 100);
  assert.equal(f.uiType, "textEdit");
  assert.equal(f.role, "input");
  assert.equal(f.dataPath, "form1/Page1/PersonalDetails/Name/FamilyName");
  assert.match(f.sourceSha256, /^[0-9a-f]{64}$/);
});

test("DOBYear has maxChars 4", () => {
  assert.equal(bySom("form1.Page1.PersonalDetails.DOBYear").maxChars, 4);
});

test("CORDates.FromYr is derived", () => {
  const f = fields.find((x) => x.somPath.endsWith("CORDates.FromYr"));
  assert.ok(f, "CORDates.FromYr not found");
  assert.equal(f.role, "derived");
});

test("ApplicationValidatedFlag (access=protected) is derived", () => {
  const f = fields.find((x) => x.somPath.endsWith(".ApplicationValidatedFlag"));
  assert.ok(f, "ApplicationValidatedFlag not found");
  assert.equal(f.role, "derived");
});

test("buttons are derived and have no data path", () => {
  const buttons = fields.filter((f) => f.uiType === "button");
  assert.equal(buttons.length, 3);
  for (const b of buttons) {
    assert.equal(b.role, "derived");
    assert.equal(b.dataPath, "");
  }
});

test("exclGroups are one field each; their Yes/No children are not listed", () => {
  const groups = fields.filter((f) => f.uiType === "exclGroup");
  assert.deepEqual(groups.map((g) => g.somPath.split(".").pop()).sort(), [
    "AliasNameIndicator", "PCRIndicator", "SameAsCORIndicator",
  ]);
  assert.ok(!fields.some((f) => /\.(Yes|No)$/.test(f.somPath)));
});

test("field count under form1.Page1 matches an independent template walk", () => {
  const dom = parseXml(TEMPLATE);
  const form1 = childElements(dom.documentElement!).find((e) => e.getAttribute("name") === "form1")!;
  const page1 = childElements(form1).find((e) => e.getAttribute("name") === "Page1")!;
  const plain = Array.from(page1.getElementsByTagName("field")).filter(
    (f) => f.parentNode && (f.parentNode as unknown as Element).localName !== "exclGroup",
  ).length;
  const groups = page1.getElementsByTagName("exclGroup").length;
  assert.equal(fields.length, plain + groups);
});

test("somPaths are unique and every field has a section", () => {
  assert.equal(new Set(fields.map((f) => f.somPath)).size, fields.length);
  for (const f of fields) assert.ok(f.section.length > 0, f.somPath);
});

test("scope filter: a prefix that matches nothing yields no fields", async () => {
  assert.deepEqual(await extractFields(TEMPLATE, ["form1.NoSuchPage"]), []);
});
