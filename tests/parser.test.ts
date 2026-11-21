import assert from "node:assert/strict";
import { test } from "node:test";
import { PdfDict, PdfName, PdfRef, PdfString, ascii, latin1 } from "../plugins/xfa/src/pdf/objects.ts";
import { Parser } from "../plugins/xfa/src/pdf/parser.ts";
import { serialize } from "../plugins/xfa/src/pdf/writer.ts";

const parse = (s: string) => new Parser(ascii(s)).parseObject();

test("parses dictionaries, arrays, refs, numbers, names", () => {
  const d = parse("<</Type/XRef/W[1 4 2]/Root 1 0 R/Size 12/Scale -0.5/A#20B true/N null>>") as PdfDict;
  assert.equal((d.get("Type") as PdfName).name, "XRef");
  assert.deepEqual(d.get("W"), [1, 4, 2]);
  assert.deepEqual(d.get("Root"), new PdfRef(1, 0));
  assert.equal(d.get("Scale"), -0.5);
  assert.equal(d.get("A B"), true);
  assert.equal(d.get("N"), null);
});

test("two integers not followed by R stay numbers", () => {
  assert.deepEqual(parse("[0 1352231 1364463 1008]"), [0, 1352231, 1364463, 1008]);
});

test("literal strings: escapes, octal, nesting, line continuation", () => {
  const s = parse("(a\\(b\\)\\n\\101(nested)\\\nend)") as PdfString;
  assert.equal(latin1(s.bytes), "a(b)\nA(nested)end");
  assert.equal(latin1((parse("<48 65 6C6C6F7>") as PdfString).bytes), "Hello\x70");
});

test("comments are skipped", () => {
  assert.deepEqual(parse("% comment\n[1 % inner\n2]"), [1, 2]);
});

test("serialize round-trips through the parser", () => {
  const d = new PdfDict();
  d.set("Type", new PdfName("Embedded File"));
  d.set("ID", [new PdfString(Uint8Array.from([0, 255, 16]))]);
  d.set("Ref", new PdfRef(117, 0));
  d.set("F", 1.25);
  const back = parse(serialize(d)) as PdfDict;
  assert.equal((back.get("Type") as PdfName).name, "Embedded File");
  assert.deepEqual((back.get("ID") as PdfString[])[0].bytes, Uint8Array.from([0, 255, 16]));
  assert.deepEqual(back.get("Ref"), new PdfRef(117, 0));
  assert.equal(back.get("F"), 1.25);
});
