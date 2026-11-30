// Task 2.1: JS tokenizer and the inert / ui-only / blocklist classifiers, on real page-1 snippets.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { classifyScript, codeOnly } from "../plugins/xfa/src/map/js-tokens.ts";
import { mapSources } from "../plugins/xfa/src/map/sources.ts";

test("codeOnly drops comments and string contents but keeps code", () => {
  assert.equal(codeOnly(`//Nothing\n`).trim(), "");
  assert.equal(codeOnly(`/* a */ x = "console.show()"; // y`).replace(/\s+/g, " ").trim(), 'x = "";');
  assert.equal(codeOnly(`x = 'it\\'s //not a comment'; y();`).replace(/\s+/g, " ").trim(), "x = ''; y();");
});

test("comment-only script is inert", () => {
  assert.deepEqual(classifyScript("//Nothing\n"), { kind: "inert", why: "comments-only" });
});

test("focus-advance change script is inert ui-only", () => {
  const c = classifyScript(`\n var myValue = xfa.event.newText;\n if (myValue.length == 4) xfa.host.setFocus(DOBMonth);\n`);
  assert.equal(c?.kind, "inert");
  assert.equal((c as { why: string }).why, "ui-only");
});

test("a look-alike that does more is NOT inert", () => {
  const c = classifyScript(`var myValue = xfa.event.newText; if (myValue.length == 4) xfa.host.setFocus(DOBMonth); Foo.rawValue = "1";`);
  assert.notEqual(c?.kind, "inert");
});

test("blocklist: debug console, layout, dynamic SOM, form state", () => {
  const reason = (s: string) => (classifyScript(s) as { reason: string } | null)?.reason;
  assert.match(reason(" console.show(); ")!, /console/);
  assert.match(reason("this.h = '1.3071in'; Text6.h = '1.3071in';")!, /layout/);
  assert.match(reason('//hide the javascript warning\n JavaScriptMessage.presence = "hidden";')!, /layout/);
  assert.match(reason('xfa.resolveNode("a[" + i + "]").rawValue = 1;')!, /dynamic SOM/);
  assert.match(reason('globValidatePressed.value = "true";')!, /form state/);
});

test("words inside strings or comments do not trigger the blocklist", () => {
  assert.equal(classifyScript(`// console.show()\nval.validateName(this);`), null);
  assert.equal(classifyScript(`x = "globValidatePressed";`), null);
});

test("ordinary library calls are left for the translators (null)", () => {
  assert.equal(classifyScript("val.validateName(this);"), null);
});

test("on the real template: no page-1 change script is left as 'no translator yet'", async () => {
  const t = readFileSync("out/inspect/packet_template.xml", "utf8");
  const r = await mapSources(t, ["form1.Page1"]);
  assert.ok(!r.rules.some((x) => x.eventOrElement.startsWith("event:change") && x.reason === "no translator yet"));
  assert.ok(r.inert.some((i) => i.why === "ui-only"));
  const consoleRule = r.rules.find((x) => x.eventOrElement.startsWith("event:click") && /console/.test(x.reason ?? ""));
  assert.ok(consoleRule, "console.show() click script gets a specific reason");
  assert.equal(consoleRule.status, "unsupported");
});
