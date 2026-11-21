// Spike step 4: independent check with pdf.js's XFA engine (what Firefox uses).
// Loads the PDF with XFA enabled, maps each rendered field (by xfaName) to the
// value pdf.js would display, and compares against the expected values by
// field name, so dropdown options cannot produce false positives.
// Usage: node xfa_render.mjs <pdf> <values.json>
import { readFileSync } from "node:fs";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";

const [pdfPath, valuesPath] = process.argv.slice(2);
const values = JSON.parse(readFileSync(valuesPath, "utf8"));
const data = new Uint8Array(readFileSync(pdfPath));
const doc = await pdfjs.getDocument({ data, enableXfa: true, verbosity: 0 }).promise;
console.log("isPureXfa:", doc.isPureXfa, "pages:", doc.numPages);

function controlValue(node) {
  if (!node || typeof node !== "object") return undefined;
  const a = node.attributes || {};
  if (node.name === "textarea") return a.textContent ?? "";
  if (node.name === "input") return a.value ?? (a.checked ? "checked" : "");
  if (node.name === "select") {
    const sel = (node.children || []).find((o) => o.attributes?.selected);
    return sel ? sel.attributes.value ?? sel.value : "";
  }
  for (const c of node.children || []) {
    const v = controlValue(c);
    if (v !== undefined) return v;
  }
  return undefined;
}

const fields = new Map(); // xfaName -> [{value, label}]
(function walk(node) {
  if (!node || typeof node !== "object") return;
  const a = node.attributes || {};
  if (a.xfaName && (a.class || []).includes("xfaField")) {
    const list = fields.get(a.xfaName) || [];
    list.push(controlValue(node));
    fields.set(a.xfaName, list);
  }
  (node.children || []).forEach(walk);
})(doc.allXfaHtml);

let ok = true;
for (const [path, want] of Object.entries(values)) {
  const name = path.split("/").pop();
  const got = fields.get(name) || [];
  const hit = got.includes(want);
  ok &&= hit;
  console.log(`[${hit ? "PASS" : "FAIL"}] ${name}: expected ${JSON.stringify(want)}, rendered ${JSON.stringify(got)}`);
}
console.log(`rendered fields: ${fields.size}`);
console.log("RESULT:", ok ? "PASS" : "FAIL");
process.exit(ok ? 0 : 1);
