// XFDL 4.0 reader (W3C Note "XFDL Version 4.0 Specification"). Browser-compatible.
// Items are the sid-bearing children of <page>; options are their child elements; array options
// carry content="array" with <ae> or named children; computed values carry content="compute".
import { child, children, parse, XmlError, type XNode } from "./xml.ts";

export const ITEM_TYPES = ["field", "popup", "list", "combobox", "check", "radio", "cell", "button", "label", "signature", "help", "data", "line", "box", "spacer", "action"] as const;

export interface XfdlItem {
  page: string;
  sid: string;
  type: string;
  node: XNode;
  label: string;
  value: string;
  valueComputed: boolean;
  group?: string;
  readonly: boolean;
  format?: XfdlFormat;
}

export interface XfdlFormat {
  node: XNode;
  /** First array element: the data type (string, integer, …). */
  dataType: string;
  /** Unnamed flags after the data type (mandatory, upper_case, …). */
  flags: string[];
  /** Array elements whose value is a compute. */
  computedFlags: number;
  range?: string[];
  length?: string[];
  template?: string[];
  message?: string;
  /** Named suboptions the reader does not know. */
  unknown: string[];
}

export interface XfdlForm {
  version: string;
  pages: { sid: string; items: XfdlItem[] }[];
  root: XNode;
  text: string;
}

export function decodeXfdl(bytes: Uint8Array): string {
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  // Later IBM Forms files may be "application/vnd.xfdl;content-encoding=base64-gzip": not supported.
  if (/^application\/(vnd\.)?xfdl/i.test(text.trimStart())) throw new XmlError("encoded XFDL (base64-gzip) is not supported; only plain XML XFDL 4.x");
  return text;
}

export function readXfdl(bytes: Uint8Array): XfdlForm {
  const text = decodeXfdl(bytes);
  const root = parse(text);
  const xfdl = child(root, "XFDL");
  if (!xfdl) throw new XmlError("not an XFDL document: no <XFDL> root");
  const pages = children(xfdl, "page").map((p) => {
    const psid = p.attrs.sid;
    if (!psid) throw new XmlError("page without sid");
    const items = p.children.filter((c) => c.attrs.sid !== undefined).map((n) => item(psid, n));
    const seen = new Set<string>();
    for (const it of items) {
      if (seen.has(it.sid)) throw new XmlError(`duplicate sid ${psid}.${it.sid}`);
      seen.add(it.sid);
    }
    return { sid: psid, items };
  });
  return { version: xfdl.attrs.version ?? "", pages, root, text };
}

const optText = (n: XNode | undefined) => (n ? n.text.trim() : "");

function item(page: string, n: XNode): XfdlItem {
  const v = child(n, "value");
  const f = child(n, "format");
  return {
    page,
    sid: n.attrs.sid,
    type: n.name,
    node: n,
    label: optText(child(n, "label")),
    value: v ? v.text : "",
    valueComputed: v?.attrs.content === "compute",
    group: optText(child(n, "group")) || undefined,
    readonly: optText(child(n, "editstate")) === "readonly",
    format: f ? format(f) : undefined,
  };
}

function arrayValues(n: XNode): string[] {
  return n.children.filter((c) => c.name === "ae").map((c) => c.text.trim());
}

function format(n: XNode): XfdlFormat {
  const out: XfdlFormat = { node: n, dataType: "", flags: [], computedFlags: 0, unknown: [] };
  let first = true;
  for (const c of n.children) {
    if (c.attrs.content === "compute" || child(c, "compute")) {
      out.computedFlags++;
      first = false;
      continue;
    }
    if (c.name === "ae" || c.name === "type") {
      const t = c.text.trim();
      if (first) out.dataType = t;
      else out.flags.push(t);
    } else if (c.name === "range") out.range = arrayValues(c);
    else if (c.name === "length") out.length = arrayValues(c);
    else if (c.name === "template") out.template = arrayValues(c);
    else if (c.name === "message") out.message = c.text.trim();
    else out.unknown.push(c.name);
    first = false;
  }
  return out;
}

/** Does any option of the item (at any depth) hold a compute? */
export function hasCompute(n: XNode): boolean {
  return n.name === "compute" || n.children.some(hasCompute);
}
