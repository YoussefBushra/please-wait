// PDF object model: just enough to read and incrementally update XFA forms.

export class PdfError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export class PdfName {
  name: string;
  constructor(name: string) {
    this.name = name;
  }
}

/** Raw string bytes (already decrypted when read through PdfDocument). */
export class PdfString {
  bytes: Uint8Array;
  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }
}

export class PdfRef {
  num: number;
  gen: number;
  constructor(num: number, gen: number) {
    this.num = num;
    this.gen = gen;
  }
}

export class PdfDict {
  entries: Map<string, PdfObject>;
  constructor(entries: Map<string, PdfObject> = new Map()) {
    this.entries = entries;
  }
  get(key: string): PdfObject | undefined {
    return this.entries.get(key);
  }
  set(key: string, value: PdfObject): void {
    this.entries.set(key, value);
  }
}

export class PdfStream {
  dict: PdfDict;
  /** Stream bytes exactly as stored in the file (still encrypted and encoded). */
  raw: Uint8Array;
  /** Owning object, needed for per-object decryption. */
  num: number;
  gen: number;
  constructor(dict: PdfDict, raw: Uint8Array, num: number, gen: number) {
    this.dict = dict;
    this.raw = raw;
    this.num = num;
    this.gen = gen;
  }
}

export type PdfObject =
  | null
  | boolean
  | number
  | PdfName
  | PdfString
  | PdfRef
  | PdfDict
  | PdfStream
  | PdfObject[];

export function isName(o: PdfObject | undefined, name?: string): o is PdfName {
  return o instanceof PdfName && (name === undefined || o.name === name);
}

export function latin1(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return s;
}

export function ascii(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
}

/** Decodes a PDF text string (UTF-16BE with BOM, UTF-8 with BOM, else PDFDocEncoding approximated as Latin-1). */
export function textString(s: PdfString): string {
  const b = s.bytes;
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b.subarray(2));
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return new TextDecoder().decode(b.subarray(3));
  return latin1(b);
}

export function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}
