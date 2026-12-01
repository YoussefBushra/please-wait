// Independent check with pdf.js's XFA engine (the one Firefox uses): render
// the form, map each field (by xfaName) to the value pdf.js would display and
// compare by field name, so dropdown options cannot cause false positives.
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import type { Check } from "./verify.ts";

interface XfaNode {
  name?: string;
  value?: string;
  attributes?: Record<string, any>;
  children?: XfaNode[];
}

function controlValue(node: XfaNode | undefined): string | undefined {
  if (!node || typeof node !== "object") return undefined;
  const a = node.attributes ?? {};
  if (node.name === "textarea") return a.textContent ?? "";
  if (node.name === "input") return a.value ?? (a.checked ? "checked" : "");
  if (node.name === "select") {
    const sel = (node.children ?? []).find((o) => o.attributes?.selected);
    return sel ? (sel.attributes?.value ?? sel.value) : "";
  }
  for (const c of node.children ?? []) {
    const v = controlValue(c);
    if (v !== undefined) return v;
  }
  return undefined;
}

function checkedRadio(node: XfaNode | undefined): string {
  if (!node || typeof node !== "object") return "";
  const a = node.attributes ?? {};
  if (node.name === "input" && a.type === "radio" && a.checked) return String(a.xfaOn ?? "");
  for (const c of node.children ?? []) {
    const v = checkedRadio(c);
    if (v) return v;
  }
  return "";
}

export async function renderCheck(pdf: Uint8Array, values: Record<string, string>): Promise<Check[]> {
  // pdf.js may transfer (detach) the buffer it is given, so pass a copy.
  const doc = await pdfjs.getDocument({ data: pdf.slice(), enableXfa: true, verbosity: 0 }).promise;
  const fields = new Map<string, (string | undefined)[]>();
  (function walk(node: XfaNode | undefined) {
    if (!node || typeof node !== "object") return;
    const a = node.attributes ?? {};
    if (a.xfaName && (a.class ?? []).includes("xfaField")) {
      fields.set(a.xfaName, [...(fields.get(a.xfaName) ?? []), controlValue(node)]);
    }
    // An exclusion group (Yes/No radios) shows the "on" value of its checked radio.
    if (a.xfaName && (a.class ?? []).includes("xfaExclgroup")) {
      fields.set(a.xfaName, [...(fields.get(a.xfaName) ?? []), checkedRadio(node)]);
    }
    (node.children ?? []).forEach(walk);
  })((doc as unknown as { allXfaHtml: XfaNode }).allXfaHtml);

  const checks: Check[] = [{ name: "pdf.js renders it as XFA", ok: doc.isPureXfa === true, detail: `${doc.numPages} pages, ${fields.size} fields` }];
  for (const [path, want] of Object.entries(values)) {
    const name = path.split("/").pop()!.replace(/\[\d+\]$/, ""); // pdf.js names same-named siblings alike
    const got = fields.get(name) ?? [];
    checks.push({ name: `pdf.js shows ${name}`, ok: got.includes(want), detail: JSON.stringify(got) });
  }
  await doc.destroy();
  return checks;
}
