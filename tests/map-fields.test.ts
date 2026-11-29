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

// ── Task 1.5: choice options ────────────────────────────────────────────────
test("Citizenship has more than 150 options; Albania is {081, Albania}", () => {
  const f = bySom("form1.Page1.PersonalDetails.Citizenship.Citizenship");
  assert.ok(f.options && f.options.length > 150, `got ${f.options?.length}`);
  assert.deepEqual(f.options.find((o) => o.label === "Albania"), { value: "081", label: "Albania" });
});

test("Sex options come from GenderMelList and the blank placeholder is dropped", () => {
  const f = fields.find((x) => x.somPath.endsWith(".Sex"));
  assert.ok(f?.options && f.options.length > 0);
  assert.ok(f.options.every((o) => o.value !== "" || o.label !== ""));
  assert.ok(f.options.every((o) => o.label.length > 0));
});

test("AliasNameIndicator exclGroup options come from the child <items>", () => {
  const f = fields.find((x) => x.somPath.endsWith(".AliasNameIndicator"));
  assert.ok(f?.options);
  assert.deepEqual(
    [...f.options].sort((a, b) => a.value.localeCompare(b.value)),
    [{ value: "N", label: "No" }, { value: "Y", label: "Yes" }],
  );
});

test("static-only list (VisaType) pairs display and save items", () => {
  const f = fields.find((x) => x.somPath.endsWith(".VisaType"));
  assert.ok(f?.options);
  assert.ok(f.options.length >= 2);
  assert.ok(f.options.every((o) => o.value && o.label));
});

test("bindItems that also carry non-blank static items are left unresolved (fail closed)", () => {
  // One PreviousCOR Status list has a static "Student"/"05" item next to bindItems.
  const ambiguous = fields.filter((f) => f.uiType === "choiceList" && f.options === undefined);
  assert.ok(ambiguous.length >= 1);
  assert.ok(ambiguous.every((f) => f.somPath.endsWith(".Status")));
});

test("every other choiceList on page 1 has options", () => {
  for (const f of fields.filter((x) => x.uiType === "choiceList" && !x.somPath.endsWith(".Status"))) {
    assert.ok(f.options && f.options.length > 0, f.somPath);
  }
});
