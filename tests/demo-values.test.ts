// The judge-demo answer set (fixtures/imm5257/synthetic_page{1,2,3}.json) against the form's own
// util format rules, in the same node:vm harness as tests/differential.test.ts (test only, never
// in the app). For each value: read the field's <validate> and exit scripts from the template, follow their
// val.* calls to the util.validateFormat("<type>") calls they make, and run the value through
// each (its exit-event script too). A field whose scripts reach no util format rule is a gap, and every gap must be
// listed in docs/adobe-check.md ("Demo answers without a util format rule"), so none is skipped
// silently.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import type { Element } from "@xmldom/xmldom";
import { childElements, parseXml } from "../plugins/xfa/src/datasets.ts";
import { cutFunction } from "../plugins/xfa/src/map/js-tokens.ts";
import { VALUES } from "./helpers/imm-values.ts";

const root = parseXml(readFileSync("out/inspect/packet_template.xml", "utf8")).documentElement!;
const objectText = (n: string) => Array.from(root.getElementsByTagName("script")).find((s) => s.getAttribute("name") === n)?.textContent ?? "";
const ctx: Record<string, unknown> = { console: { show() {}, println() {} }, messages: { getMessage: (k: string) => k }, xfa: {} };
vm.runInNewContext(objectText("util"), ctx);
ctx.util = ctx; // the script object refers to itself as util.*
const util = ctx as unknown as { validateFormat(t: string, v: string): [boolean] };

/** Comments removed, so commented-out calls do not count (a // must start a line or follow
 *  whitespace or ; { }, which keeps "//" inside the form's regular expressions intact). */
const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[\s;{}])\/\/[^\n]*/g, "$1");

/** The field's own checks: its <validate> script and its exit-event script (the form runs both
 *  on the field), found by SOM path (unnamed containers are transparent). */
function fieldScripts(somPath: string): string {
  let node: Element | undefined = root;
  for (const seg of somPath.split(".")) {
    const m = /^(.*)\[(\d+)\]$/.exec(seg);
    const name = m ? m[1] : seg;
    const index = m ? Number(m[2]) : 0;
    const found: Element[] = [];
    const walk = (el: Element) => {
      for (const c of childElements(el)) {
        if (c.getAttribute("name") === name) found.push(c);
        else if (!c.getAttribute("name") && ["subform", "area", "subformSet"].includes(c.localName ?? "")) walk(c);
      }
    };
    walk(node!);
    node = found[index];
    if (!node) throw new Error(`${somPath}: ${seg} not in the template`);
  }
  const kids = childElements(node!);
  const v = kids.find((c) => c.localName === "validate");
  const exit = kids.find((c) => c.localName === "event" && c.getAttribute("activity") === "exit");
  return [v, exit].map((el) => el && childElements(el).find((c) => c.localName === "script")?.textContent).filter(Boolean).join("\n");
}

/** util.validateFormat types reached from a script, following val.* / util.* / utilDates.* calls. */
function formatTypes(src: string, seen = new Set<string>()): string[] {
  src = code(src);
  const out = [...src.matchAll(/util\.validateFormat\(\s*"([^"]+)"/g)].map((m) => m[1]);
  for (const [, obj, fn] of src.matchAll(/\b(val|util|utilDates)\.(\w+)\(/g)) {
    const key = `${obj}.${fn}`;
    if (seen.has(key) || fn === "validateFormat") continue;
    seen.add(key);
    let body = "";
    try { body = cutFunction(objectText(obj), fn); } catch { continue; }
    out.push(...formatTypes(body, seen));
  }
  return [...new Set(out)];
}

const checked: { field: string; value: string; types: string[] }[] = [];
const gaps: string[] = [];
for (const [field, value] of Object.entries(VALUES)) {
  const types = formatTypes(fieldScripts(field));
  if (types.length) checked.push({ field, value, types });
  else gaps.push(field);
}

test("every demo value with a util format rule passes it (the form's own JavaScript)", () => {
  assert.ok(checked.length >= 20, `only ${checked.length} values reach a util rule`);
  const failures = checked.flatMap(({ field, value, types }) => types.filter((t) => !util.validateFormat(t, value.trim())[0]).map((t) => `${field} = ${JSON.stringify(value)} fails util.validateFormat("${t}")`));
  assert.deepEqual(failures, []);
});

test("the contact block is filled and checked: telephone, alternate telephone, Canadian postal code, email", () => {
  const C = "form1.Page2.ContactInformation.contact.";
  const by = (s: string) => checked.find((c) => c.field === C + s);
  for (const [s, t] of [["PhoneNumbers.Phone.NANumber.AreaCode", "AreaCode"], ["PhoneNumbers.Phone.NANumber.FirstThree", "AreaCode"], ["PhoneNumbers.Phone.NANumber.LastFive", "PhoneNAN"],
    ["PhoneNumbers.AltPhone.NANumber.AreaCode", "AreaCode"], ["PhoneNumbers.AltPhone.NANumber.LastFive", "PhoneNAN"], ["PhoneNumbers.Phone.NumberCountry", "CountryCode"],
    ["AddressRow2.PostalCode.PostalCode", "PostalCode"], ["FaxEmail.Email", "Email"]] as const) {
    assert.ok(by(s)?.types.includes(t), `${s} should be checked by ${t}`);
  }
  const phone = ["AreaCode", "FirstThree", "LastFive"].map((p) => VALUES[`${C}PhoneNumbers.Phone.NANumber.${p}`]).join("-");
  const alt = ["AreaCode", "FirstThree", "LastFive"].map((p) => VALUES[`${C}PhoneNumbers.AltPhone.NANumber.${p}`]).join("-");
  assert.notEqual(phone, alt, "the alternate telephone differs");
  assert.match(VALUES[`${C}PhoneNumbers.Phone.NANumber.AreaCode`], /^[2-9]\d{2}$/);
  assert.equal(VALUES[`${C}AddressRow2.Country.Country`], "511", "address country is Canada");
  // Canada: the form's validatePostalCodeBasedOnCountry also requires util.isCanadianPostalCode.
  assert.equal((ctx as { isCanadianPostalCode(v: string): boolean }).isCanadianPostalCode(VALUES[`${C}AddressRow2.PostalCode.PostalCode`]), true);
});

test("nothing word-shaped in a numeric field: country and choice codes are digits", () => {
  const m = JSON.parse(readFileSync("fixtures/imm5257/interaction_model.json", "utf8")) as { fields: { somPath: string; uiType: string; options?: { value: string }[] }[] };
  for (const [field, value] of Object.entries(VALUES)) {
    const f = m.fields.find((x) => x.somPath === field)!;
    if (f.options?.length) assert.ok(f.options.some((o) => o.value === value), `${field} = ${value} is not one of its options`);
    if (/Country(ofIssue)?$/.test(field)) assert.match(value, /^\d+$/, field);
  }
});

test("every demo value without a util format rule is listed as a gap in docs/adobe-check.md", () => {
  const doc = readFileSync("docs/adobe-check.md", "utf8");
  const start = doc.indexOf("### Demo answers without a util format rule");
  assert.ok(start >= 0, "gap section missing");
  const section = doc.slice(start, doc.indexOf("\n## ", start) === -1 ? undefined : doc.indexOf("\n## ", start));
  const listed = [...section.matchAll(/^- `([^`]+)`/gm)].map((m) => m[1]);
  assert.deepEqual([...listed].sort(), [...gaps].sort());
});
