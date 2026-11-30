// Task 2.3 (pulled forward for X.2): cut functions out of script objects.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { sha256Hex } from "../core/provenance.ts";
import { parseXml } from "../plugins/xfa/src/datasets.ts";
import { cutFunction, maskCode } from "../plugins/xfa/src/map/js-tokens.ts";

const dom = parseXml(readFileSync("out/inspect/packet_template.xml", "utf8"));
const object = (n: string) => Array.from(dom.getElementsByTagName("script")).find((s) => s.getAttribute("name") === n)!.textContent!;

test("maskCode keeps length and blanks strings and comments", () => {
  const src = `a = "}{"; // }\n/* { */ b();`;
  const m = maskCode(src);
  assert.equal(m.length, src.length);
  assert.ok(!m.includes("}{"));
  assert.ok(m.includes("b();"));
});

test("cuts val.validateName and validateForm.validateNames from the real template", () => {
  const vn = cutFunction(object("val"), "validateName");
  assert.ok(vn.startsWith("function validateName"));
  assert.ok(vn.endsWith("}"));
  const names = cutFunction(object("validateForm"), "validateNames");
  assert.ok(names.includes('oAliasIndicator.rawValue == "N"'));
  assert.ok(names.includes("oAliasGivenName = null;"));
});

test("braces inside strings and comments do not end the function", () => {
  const src = `function f(){ var s = "}"; /* } */ // }\n return 1; }\nfunction g(){}`;
  assert.equal(cutFunction(src, "f"), `function f(){ var s = "}"; /* } */ // }\n return 1; }`);
});

test("missing or unbalanced → throws", () => {
  assert.throws(() => cutFunction("function f(){ {", "f"), /unbalanced/);
  assert.throws(() => cutFunction("function f(){}", "g"), /not found/);
});

test("hash is stable across runs", async () => {
  const a = await sha256Hex(cutFunction(object("validateForm"), "validateCOR"));
  const b = await sha256Hex(cutFunction(object("validateForm"), "validateCOR"));
  assert.equal(a, b);
});

test("regex literals are masked: braces, quotes and slashes inside them do not count", () => {
  const src = `function f(){ r = /^[}"'\\/]+$/; if (a / b > 1) { x(); } return /{/.test(s); }\nfunction g(){}`;
  assert.equal(cutFunction(src, "f"), src.slice(0, src.indexOf("\nfunction g")));
  assert.equal(maskCode("x = a / b / c;"), "x = a / b / c;");
});

test("cuts util.validateFormat, whose regexes contain quotes and braces", () => {
  const vf = cutFunction(object("util"), "validateFormat");
  assert.ok(vf.includes('case "Name":'));
  assert.ok(vf.trimEnd().endsWith("}"));
  assert.ok(vf.includes("r = null;"));
});
