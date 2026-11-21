// Incremental update writer. The original file is never modified: new object
// versions and a new cross-reference section are appended after %%EOF, so the
// original bytes (and any signature ByteRange over them) stay intact.
import type { PdfDocument } from "./document.ts";
import { PdfDict, PdfError, PdfName, PdfRef, PdfStream, PdfString, ascii, concat, type PdfObject } from "./objects.ts";

export interface StreamReplacement {
  num: number;
  gen: number;
  /** New stream dictionary (Length is set by the writer). */
  dict: PdfDict;
  /** Encoded stream data, before encryption. */
  data: Uint8Array;
}

const DELIMS = "()<>[]{}/%#";

function name(n: string): string {
  let out = "/";
  for (const ch of n) {
    const c = ch.charCodeAt(0);
    out += c < 0x21 || c > 0x7e || DELIMS.includes(ch) ? "#" + c.toString(16).padStart(2, "0") : ch;
  }
  return out;
}

export function serialize(o: PdfObject): string {
  if (o === null) return "null";
  if (typeof o === "boolean") return String(o);
  if (typeof o === "number") {
    if (!Number.isFinite(o)) throw new PdfError("syntax", "non-finite number");
    return Number.isInteger(o) ? String(o) : o.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
  }
  if (o instanceof PdfName) return name(o.name);
  if (o instanceof PdfString) return "<" + [...o.bytes].map((b) => b.toString(16).padStart(2, "0")).join("") + ">";
  if (o instanceof PdfRef) return `${o.num} ${o.gen} R`;
  if (Array.isArray(o)) return "[" + o.map(serialize).join(" ") + "]";
  if (o instanceof PdfDict) return "<<" + [...o.entries].map(([k, v]) => `${name(k)} ${serialize(v)}`).join("") + ">>";
  if (o instanceof PdfStream) throw new PdfError("syntax", "cannot serialize a stream inline");
  throw new PdfError("syntax", "unknown object");
}

function containsString(o: PdfObject | undefined): boolean {
  if (o instanceof PdfString) return true;
  if (Array.isArray(o)) return o.some(containsString);
  if (o instanceof PdfDict) return [...o.entries.values()].some(containsString);
  return false;
}

export async function appendIncrementalUpdate(doc: PdfDocument, replacements: StreamReplacement[]): Promise<Uint8Array> {
  const parts: Uint8Array[] = [doc.bytes];
  let length = doc.bytes.length;
  const push = (b: Uint8Array | string) => {
    const bytes = typeof b === "string" ? ascii(b) : b;
    parts.push(bytes);
    length += bytes.length;
  };
  if (doc.bytes[doc.bytes.length - 1] !== 0x0a) push("\n");

  const rows: { num: number; gen: number; offset: number }[] = [];
  for (const r of replacements) {
    // Strings in a new dictionary would need encryption too; refuse rather than write them in clear.
    if (doc.security && containsString(r.dict)) throw new PdfError("unsupported", "replacement dictionary contains strings");
    const body = doc.security ? await doc.security.encrypt(r.data, r.num, r.gen, doc.security.streams) : r.data;
    const dict = new PdfDict(new Map(r.dict.entries));
    dict.set("Length", body.length);
    rows.push({ num: r.num, gen: r.gen, offset: length });
    push(`${r.num} ${r.gen} obj\n${serialize(dict)}\nstream\n`);
    push(body);
    push("\nendstream\nendobj\n");
  }

  const t = doc.trailer;
  const size = Number(t.get("Size"));
  const inherited = (d: PdfDict) => {
    d.set("Root", t.get("Root")!);
    for (const k of ["Info", "Encrypt", "ID"]) {
      const v = t.get(k);
      if (v !== undefined) d.set(k, v);
    }
    d.set("Prev", doc.startxref);
  };

  if (doc.xrefKind === "stream") {
    const xrefNum = size;
    const xrefOffset = length;
    const all = [...rows, { num: xrefNum, gen: 0, offset: xrefOffset }].sort((a, b) => a.num - b.num);
    const data = new Uint8Array(all.length * 7);
    const view = new DataView(data.buffer);
    all.forEach((row, i) => {
      view.setUint8(i * 7, 1);
      view.setUint32(i * 7 + 1, row.offset);
      view.setUint16(i * 7 + 5, row.gen);
    });
    const d = new PdfDict();
    d.set("Type", new PdfName("XRef"));
    d.set("Size", xrefNum + 1);
    inherited(d);
    d.set("W", [1, 4, 2]);
    d.set("Index", all.flatMap((row) => [row.num, 1]));
    d.set("Length", data.length);
    push(`${xrefNum} 0 obj\n${serialize(d)}\nstream\n`);
    push(data);
    push(`\nendstream\nendobj\nstartxref\n${xrefOffset}\n%%EOF\n`);
  } else {
    const xrefOffset = length;
    let table = "xref\n";
    for (const row of [...rows].sort((a, b) => a.num - b.num)) {
      table += `${row.num} 1\n${String(row.offset).padStart(10, "0")} ${String(row.gen).padStart(5, "0")} n\r\n`;
    }
    const d = new PdfDict();
    d.set("Size", Math.max(size, ...rows.map((r) => r.num + 1)));
    inherited(d);
    push(`${table}trailer\n${serialize(d)}\nstartxref\n${xrefOffset}\n%%EOF\n`);
  }
  return concat(parts);
}
