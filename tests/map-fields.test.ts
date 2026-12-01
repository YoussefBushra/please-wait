// Task 1.4: page-1 field table, built from the real template.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { childElements, parseXml } from "../plugins/xfa/src/datasets.ts";
import { extractFields } from "../plugins/xfa/src/map/fields.ts";
import { choiceOptions, loadLov } from "../plugins/xfa/src/map/options.ts";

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

test("Row3 Status: its static Student/05 item is in the LOV, so the LOV list is used", () => {
  const f = bySom("form1.Page1.PersonalDetails.Fragment1.PreviousCOR.Row3.Status");
  assert.ok(f.options && f.options.length > 5);
  assert.ok(f.options.some((o) => o.value === "05" && o.label === "Student"));
});

test("bindItems plus a static item that is NOT in the LOV stays unresolved (fail closed)", () => {
  const xml = `<template><subform name="form1"><subform name="Page1"><variables><script name="LOV">&lt;LOV&gt;&lt;AList&gt;&lt;A lic="1"&gt;One&lt;/A&gt;&lt;/AList&gt;&lt;/LOV&gt;</script></variables>
    <field name="F"><ui><choiceList/></ui><items><text>Two</text></items><items save="1"><text>2</text></items>
    <bindItems ref="xfa.datasets.LOVFile.LOV.AList.A[*]" labelRef="$" valueRef="lic"/></field>
    <field name="G"><ui><choiceList/></ui><items><text>One</text></items><items save="1"><text>1</text></items>
    <bindItems ref="xfa.datasets.LOVFile.LOV.AList.A[*]" labelRef="$" valueRef="lic"/></field></subform></subform></template>`;
  const root = parseXml(xml).documentElement!;
  const field = (n: string) => Array.from(root.getElementsByTagName("field")).find((e) => e.getAttribute("name") === n)!;
  assert.equal(choiceOptions(field("F"), loadLov(root)), null);
  assert.deepEqual(choiceOptions(field("G"), loadLov(root)), [{ value: "1", label: "One" }]);
});

test("every choiceList on page 1 has options", () => {
  for (const f of fields.filter((x) => x.uiType === "choiceList")) {
    assert.ok(f.options && f.options.length > 0, f.somPath);
  }
});

test("a repeating subform (<occur max=-1>) fails closed; same-named static copies get [n]", async () => {
  const tpl = (occur: string) => `<template><subform name="form1"><subform name="P">
    <subform name="Row">${occur}<field name="A"><ui><textEdit/></ui></field></subform>
    <subform name="Row"><field name="A"><ui><textEdit/></ui></field></subform></subform></subform></template>`;
  await assert.rejects(extractFields(tpl('<occur max="-1"/>'), ["form1.P"]), /repeating subform form1\.P\.Row/);
  const f = await extractFields(tpl(""), ["form1.P"]);
  assert.deepEqual(f.map((x) => [x.somPath, x.dataPath]), [["form1.P.Row.A", "form1/P/Row/A"], ["form1.P.Row[1].A", "form1/P/Row[1]/A"]]);
});
