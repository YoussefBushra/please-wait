// Inventory of an XFA form: packets, usage rights, fields, scripts, data shape.
// This is the "inspect" verb of the XFA plugin.
import type { Element, Node } from "@xmldom/xmldom";
import { childElements, parseXml } from "./datasets.ts";
import { PdfDocument } from "./pdf/document.ts";
import { PdfDict } from "./pdf/objects.ts";
import { getXfaPackets, packetText } from "./xfa.ts";

function* elements(node: Node): Generator<Element> {
  for (const c of childElements(node)) {
    yield c;
    yield* elements(c);
  }
}

function text(node: Node): string {
  let s = "";
  for (let c = node.firstChild; c; c = c.nextSibling) s += c.nodeType === 3 || c.nodeType === 4 ? c.nodeValue : text(c);
  return s;
}

const count = (m: Record<string, number>, k: string) => (m[k] = (m[k] ?? 0) + 1);
const sortDesc = (m: Record<string, number>) => Object.fromEntries(Object.entries(m).sort((a, b) => b[1] - a[1]));

export interface InspectResult {
  report: Record<string, unknown>;
  packets: { name: string; xml: string }[];
}

export async function inspectXfa(bytes: Uint8Array): Promise<InspectResult> {
  const doc = await PdfDocument.load(bytes);
  const catalog = await doc.catalog();
  const perms = await doc.resolve(catalog.get("Perms"));
  const acro = (await doc.resolve(catalog.get("AcroForm"))) as PdfDict;
  const pages = await doc.resolve(catalog.get("Pages"));
  const report: Record<string, unknown> = {
    usage_rights: perms instanceof PdfDict ? [...perms.entries.keys()] : [],
    acroform_keys: [...acro.entries.keys()],
    needs_rendering: catalog.get("NeedsRendering") === true,
    encrypted: doc.security ? { streams: doc.security.streams, strings: doc.security.strings } : false,
    xref: doc.xrefKind,
    pdf_pages: pages instanceof PdfDict ? pages.get("Count") : null,
  };

  const packets: { name: string; xml: string }[] = [];
  for (const p of await getXfaPackets(doc)) packets.push({ name: p.name, xml: await packetText(doc, p) });
  report.packets = packets.map((p) => [p.name, p.xml.length]);

  const template = packets.find((p) => p.name === "template");
  if (template) {
    const tree = parseXml(template.xml);
    const all = [...elements(tree)];
    const fields = all.filter((e) => e.localName === "field");
    const uiTypes: Record<string, number> = {};
    for (const f of fields) {
      const ui = childElements(f).find((c) => c.localName === "ui");
      const kind = ui && childElements(ui)[0];
      if (kind) count(uiTypes, kind.localName ?? "?");
    }
    const scripts = all.filter((e) => e.localName === "script");
    const langs: Record<string, number> = {};
    const events: Record<string, number> = {};
    for (const s of scripts) {
      count(langs, s.getAttribute("contentType") || "application/x-formcalc");
      const parent = s.parentNode as Element;
      count(events, parent.localName === "event" ? parent.getAttribute("activity") || "?" : `<${parent.localName}>`);
    }
    report.template = {
      namespace: tree.documentElement?.namespaceURI,
      fields: fields.length,
      subforms: all.filter((e) => e.localName === "subform").length,
      field_ui_types: sortDesc(uiTypes),
      scripts: scripts.length,
      script_languages: langs,
      script_events: sortDesc(events),
      script_total_chars: scripts.reduce((n, s) => n + text(s).length, 0),
      validate_elements: all.filter((e) => e.localName === "validate").length,
      picture_clauses: all.filter((e) => e.localName === "picture").length,
    };
    report.field_sample = fields.slice(0, 40).map((f) => {
      const caption = childElements(f).find((c) => c.localName === "caption");
      return { name: f.getAttribute("name"), caption: caption ? text(caption).trim().replace(/\s+/g, " ").slice(0, 80) : "" };
    });
  }
  return { report, packets };
}
