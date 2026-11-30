// prepare verb of the XFDL plugin (necropolis-kit design §4): write answers into the original
// XFDL by replacing only <value> elements of the items written. Browser-compatible, no network.
import { evaluate, type ValueMap } from "../../../core/rule-engine.ts";
import { sha256Hex } from "../../../core/provenance.ts";
import type { Check, InteractionModel } from "../../../core/schema.ts";
import { APPLIED_FLAGS } from "./map.ts";
import { readXfdl, type XfdlItem } from "./reader.ts";
import { verifyXfdl } from "./verify.ts";
import { escapeText, INVALID_XML_CHARS } from "./xml.ts";

export class XfdlError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

/** item path (PAGE.SID) → value text to store in its <value>. */
export type ItemValues = Record<string, string>;

export async function prepareXfdl(
  original: Uint8Array, model: InteractionModel, values: ValueMap, opts: { now: Date },
): Promise<{ bytes: Uint8Array; filename: string; checks: Check[]; written: ItemValues }> {
  if ((await sha256Hex(original)) !== model.form.sha256) throw new XfdlError("form-mismatch", "this file is not the form the interaction model was built from");
  const fields = new Map(model.fields.map((f) => [f.somPath, f]));
  for (const k of Object.keys(values)) {
    const f = fields.get(k);
    if (!f) throw new XfdlError("unknown-field", `no such field in the model: ${k}`);
    if (f.role === "derived") throw new XfdlError("derived-field", `field is not writable: ${k}`);
  }
  const ev = evaluate(model, values, opts);
  const blocking = ev.issues.filter((i) => i.severity === "error");
  if (blocking.length) throw new XfdlError("invalid-values", `${blocking.length} issue(s) remain: ${blocking.map((i) => i.caption).join("; ")}`);

  const form = readXfdl(original);
  const items = new Map<string, XfdlItem>();
  for (const p of form.pages) for (const it of p.items) items.set(`${p.sid}.${it.sid}`, it);

  const written: ItemValues = {};
  for (const [key, raw] of Object.entries(ev.values)) {
    const f = fields.get(key);
    if (!f) continue;
    const value = raw.trim();
    if (INVALID_XML_CHARS.test(value)) throw new XfdlError("value", `${f.caption}: contains characters XML cannot store`);
    if (f.uiType === "exclGroup") {
      // Radio group: the chosen radio is "on", the others "off" (Note §5.14).
      if (value === "") continue;
      if (!f.options?.some((o) => o.value === value)) throw new XfdlError("value", `${f.caption}: ${value} is not one of the choices`);
      for (const o of f.options) written[`${key.split(".")[0]}.${o.value}`] = o.value === value ? "on" : "off";
      continue;
    }
    if (f.options && value !== "" && !f.options.some((o) => o.value === value)) throw new XfdlError("value", `${f.caption}: ${value} is not one of the choices`);
    const it = items.get(key);
    if (!it) throw new XfdlError("unknown-field", `item not found in the file: ${key}`);
    written[key] = formatValue(it, value);
  }
  const bytes = new TextEncoder().encode(writeValues(form.text, items, written));
  const checks = await verifyXfdl(original, bytes, written);
  const failed = checks.filter((c) => !c.ok);
  if (failed.length) throw new XfdlError("verify-failed", `export check failed: ${failed.map((c) => c.name).join("; ")}`);
  return { bytes, filename: filenameFor(model.form.formName, opts.now), checks, written };
}

/** Apply the item's format flags that the plugin implements (Note §6.14.5, default formatting). */
export function formatValue(it: XfdlItem, value: string): string {
  const f = it.format;
  if (!f || value === "" || f.dataType === "void") return value;
  let v = value;
  const flags = f.flags.filter((x) => APPLIED_FLAGS.includes(x));
  if (f.dataType === "dollar" && /^[+-]?(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(v)) v = Number(v).toFixed(2);
  if (NUMERIC.includes(f.dataType) && (flags.includes("comma_delimit") || flags.includes("space_delimit"))) {
    const sep = flags.includes("comma_delimit") ? "," : " ";
    v = v.replace(/^([+-]?)(\d+)/, (_m, s: string, d: string) => s + d.replace(/\B(?=(\d{3})+(?!\d))/g, sep));
  }
  if (f.dataType === "dollar" && flags.includes("add_ds")) v = v.startsWith("-") ? "-$" + v.slice(1) : "$" + v.replace(/^\+/, "");
  if (f.dataType === "string" || f.dataType === "") {
    if (flags.includes("upper_case")) v = v.toUpperCase();
    else if (flags.includes("lower_case")) v = v.toLowerCase();
    else if (flags.includes("title_case")) v = v.toLowerCase().replace(/(^|\s)(\S)/g, (_m, a: string, b: string) => a + b.toUpperCase());
  }
  return v;
}
const NUMERIC = ["integer", "float", "dollar"];

/** Replace (or insert) the direct <value> child of each written item; copy every other byte. */
export function writeValues(text: string, items: Map<string, XfdlItem>, written: ItemValues): string {
  const edits: { from: number; to: number; insert: string }[] = [];
  for (const [path, value] of Object.entries(written)) {
    const it = items.get(path);
    if (!it) throw new XfdlError("unknown-field", `item not found in the file: ${path}`);
    if (it.valueComputed) throw new XfdlError("derived-field", `item has a computed value: ${path}`);
    const v = it.node.children.find((c) => c.name === "value");
    const element = `<value>${escapeText(value)}</value>`;
    if (v) edits.push({ from: v.start, to: v.end, insert: element });
    else if (it.node.empty) {
      // <field sid="X"/> → <field sid="X"><value>…</value></field>
      const tag = text.slice(it.node.start, it.node.end).replace(/\s*\/>$/, ">");
      edits.push({ from: it.node.start, to: it.node.end, insert: `${tag}${element}</${it.node.name}>` });
    } else edits.push({ from: it.node.openEnd, to: it.node.openEnd, insert: element });
  }
  edits.sort((a, b) => b.from - a.from);
  let out = text;
  for (const e of edits) out = out.slice(0, e.from) + e.insert + out.slice(e.to);
  return out;
}

export function filenameFor(formName: string, now: Date): string {
  const base = formName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "form";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${base}-filled-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.xfdl`;
}

// Scaffold signature kept for the generated stub contract.
export async function prepare(original: Uint8Array, values: Record<string, string>): Promise<Uint8Array> {
  const form = readXfdl(original);
  const items = new Map<string, XfdlItem>();
  for (const p of form.pages) for (const it of p.items) items.set(`${p.sid}.${it.sid}`, it);
  return new TextEncoder().encode(writeValues(form.text, items, values));
}
