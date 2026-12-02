// Reading and writing values in the XFA datasets packet (xfa:data subtree).
// Paths are slash-separated element names below xfa:data, e.g.
// "form1/Page1/PersonalDetails/Name/FamilyName"; the first match wins at each step unless the
// segment has an index, e.g. "form1/Page5/TextField1[2]" (0-based, as in SOM).
import { DOMParser, XMLSerializer, type Document, type Element, type Node } from "@xmldom/xmldom";
import { PdfError } from "./pdf/objects.ts";

export const XFA_DATA_NS = "http://www.xfa.org/schema/xfa-data/1.0/";

// Characters that XML 1.0 cannot carry; rejecting them beats silently corrupting the form.
const INVALID_XML_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/;

export function parseXml(xml: string): Document {
  const fail = (msg: string) => {
    throw new PdfError("xml", `XFA XML is not well-formed: ${msg}`);
  };
  return new DOMParser({ onError: (level, msg) => level !== "warning" && fail(msg) }).parseFromString(xml, "text/xml");
}

export function childElements(node: Node): Element[] {
  const out: Element[] = [];
  for (let c = node.firstChild; c; c = c.nextSibling) if (c.nodeType === 1) out.push(c as Element);
  return out;
}

function dataRoot(doc: Document): Element {
  const data = doc.getElementsByTagNameNS(XFA_DATA_NS, "data")[0];
  if (!data) throw new PdfError("not-xfa", "datasets packet has no xfa:data element");
  return data;
}

function findLeaf(doc: Document, path: string): Element {
  let node = dataRoot(doc);
  for (const segment of path.split("/")) {
    // "Name[n]" selects the n-th (0-based) same-named child; plain "Name" is the first.
    const m = /^(.*)\[(\d+)\]$/.exec(segment);
    const part = m ? m[1] : segment;
    const index = m ? Number(m[2]) : 0;
    const next = childElements(node).filter((c) => c.localName === part)[index];
    if (!next) throw new PdfError("path", `field path not found: ${path} (at ${part})`);
    node = next;
  }
  if (childElements(node).length) throw new PdfError("path", `not a leaf field: ${path}`);
  return node;
}

export function setDatasetValues(xml: string, values: Record<string, string>): string {
  const doc = parseXml(xml);
  for (const [path, value] of Object.entries(values)) {
    if (typeof value !== "string") throw new PdfError("value", `value for ${path} must be a string`);
    if (INVALID_XML_CHARS.test(value)) throw new PdfError("value", `value for ${path} contains characters XML cannot store`);
    const leaf = findLeaf(doc, path);
    while (leaf.firstChild) leaf.removeChild(leaf.firstChild);
    if (value !== "") leaf.appendChild(doc.createTextNode(value));
  }
  return new XMLSerializer().serializeToString(doc);
}

export function getDatasetValue(xml: string, path: string): string {
  return findLeaf(parseXml(xml), path).textContent ?? "";
}

/** Values at the given paths; a path absent from this datasets packet is left out. */
export function getDatasetValues(xml: string, paths: string[]): Record<string, string> {
  const doc = parseXml(xml);
  const out: Record<string, string> = {};
  for (const p of paths) {
    try { out[p] = findLeaf(doc, p).textContent ?? ""; } catch (e) { if ((e as PdfError).code !== "path") throw e; }
  }
  return out;
}
