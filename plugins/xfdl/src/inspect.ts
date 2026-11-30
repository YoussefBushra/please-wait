// inspect verb of the XFDL plugin: inventory of pages, items, formats, computes and signatures.
// Browser-compatible.
import { hasCompute, readXfdl } from "./reader.ts";

export interface XfdlInspection {
  version: string;
  pages: { sid: string; items: number }[];
  items: Record<string, number>;
  formats: { dataTypes: Record<string, number>; flags: Record<string, number>; suboptions: Record<string, number> };
  computes: number;
  signatures: number;
}

export async function inspect(original: Uint8Array): Promise<XfdlInspection> {
  const form = readXfdl(original);
  const count = (m: Record<string, number>, k: string) => (m[k] = (m[k] ?? 0) + 1);
  const out: XfdlInspection = {
    version: form.version,
    pages: form.pages.map((p) => ({ sid: p.sid, items: p.items.length })),
    items: {}, formats: { dataTypes: {}, flags: {}, suboptions: {} }, computes: 0, signatures: 0,
  };
  for (const p of form.pages) {
    for (const it of p.items) {
      count(out.items, it.type);
      if (hasCompute(it.node)) out.computes++;
      if (it.type === "signature" || it.node.children.some((c) => c.name === "type" && c.text.trim() === "signature")) out.signatures++;
      const f = it.format;
      if (!f) continue;
      if (f.dataType) count(out.formats.dataTypes, f.dataType);
      for (const x of f.flags) count(out.formats.flags, x);
      for (const [k, v] of [["range", f.range], ["length", f.length], ["template", f.template], ["message", f.message]] as const) if (v) count(out.formats.suboptions, k);
    }
  }
  return out;
}
