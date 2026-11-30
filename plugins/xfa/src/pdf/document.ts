// Read-only view of a PDF: cross-reference chain (tables and streams, incl.
// hybrid files), object streams, decryption. Objects are loaded lazily.
import { decodeStreamData } from "./filters.ts";
import { PdfDict, PdfError, PdfRef, PdfStream, PdfString, isName, latin1, type PdfObject } from "./objects.ts";
import { Parser } from "./parser.ts";
import { StandardSecurity } from "./security.ts";

export type XrefEntry =
  | { type: 0 }
  | { type: 1; offset: number; gen: number }
  | { type: 2; stream: number; index: number };

export class PdfDocument {
  bytes: Uint8Array;
  entries = new Map<number, XrefEntry>();
  /** Trailer of the latest revision (for xref streams: the stream's dictionary). */
  trailer = new PdfDict();
  /** Offset of the latest cross-reference section. */
  startxref = 0;
  /** Offsets of every xref section in the /Prev chain, newest first. */
  private xrefChain: number[] = [];
  xrefKind: "table" | "stream" = "table";
  security: StandardSecurity | null = null;
  private encryptNum = -1;
  private cache = new Map<number, PdfObject>();

  private constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }

  static async load(bytes: Uint8Array, password = ""): Promise<PdfDocument> {
    const doc = new PdfDocument(bytes);
    doc.startxref = doc.findStartxref();
    await doc.readXrefChain();
    const enc = doc.trailer.get("Encrypt");
    if (enc !== undefined && enc !== null) {
      if (enc instanceof PdfRef) doc.encryptNum = enc.num;
      const dict = await doc.resolve(enc);
      if (!(dict instanceof PdfDict)) throw new PdfError("syntax", "invalid /Encrypt");
      const id = doc.trailer.get("ID");
      const id0 = Array.isArray(id) && id[0] instanceof PdfString ? id[0].bytes : new Uint8Array(0);
      doc.security = StandardSecurity.open(dict, id0, password);
    }
    return doc;
  }

  /** xref offsets of each revision, oldest first (the last one is `startxref`). */
  revisions(): number[] {
    return [...this.xrefChain].reverse();
  }

  private findStartxref(): number {
    const tail = latin1(this.bytes.subarray(Math.max(0, this.bytes.length - 2048)));
    const m = [...tail.matchAll(/startxref\s+(\d+)/g)].pop();
    if (!m) throw new PdfError("syntax", "no startxref found; not a PDF or truncated");
    return Number(m[1]);
  }

  private setIfMissing(num: number, e: XrefEntry) {
    if (!this.entries.has(num)) this.entries.set(num, e);
  }

  private async readXrefChain(): Promise<void> {
    const seen = new Set<number>();
    let offset: number | null = this.startxref;
    let first = true;
    while (offset !== null && !seen.has(offset)) {
      seen.add(offset);
      this.xrefChain.push(offset);
      const p = new Parser(this.bytes, offset);
      let trailer: PdfDict;
      let kind: "table" | "stream";
      if (p.acceptKeyword("xref")) {
        trailer = this.readXrefTable(p);
        kind = "table";
        const stm = trailer.get("XRefStm");
        if (typeof stm === "number") await this.readXrefStream(new Parser(this.bytes, stm));
      } else {
        trailer = await this.readXrefStream(p);
        kind = "stream";
      }
      if (first) {
        this.trailer = trailer;
        this.xrefKind = kind;
        first = false;
      }
      const prev = trailer.get("Prev");
      offset = typeof prev === "number" ? prev : null;
    }
  }

  private readXrefTable(p: Parser): PdfDict {
    for (;;) {
      if (p.acceptKeyword("trailer")) {
        const t = p.parseObject();
        if (!(t instanceof PdfDict)) p.fail("invalid trailer");
        return t;
      }
      const start = p.readInt();
      const count = p.readInt();
      for (let i = 0; i < count; i++) {
        const offset = p.readInt();
        const gen = p.readInt();
        const kind = p.readKeyword();
        this.setIfMissing(start + i, kind === "n" ? { type: 1, offset, gen } : { type: 0 });
      }
    }
  }

  private async readXrefStream(p: Parser): Promise<PdfDict> {
    const ind = p.parseIndirect();
    const dict = ind.obj;
    if (!(dict instanceof PdfDict) || ind.streamStart === null || !isName(dict.get("Type"), "XRef")) {
      p.fail("expected a cross-reference stream");
    }
    const length = dict.get("Length");
    if (typeof length !== "number") p.fail("cross-reference stream /Length must be direct");
    // Cross-reference streams are never encrypted.
    const data = await decodeStreamData(this.bytes.subarray(ind.streamStart, ind.streamStart + length), dict);
    const W = (dict.get("W") as number[]).map(Number);
    const size = Number(dict.get("Size"));
    const index = (dict.get("Index") as number[] | undefined)?.map(Number) ?? [0, size];
    const rowLen = W[0] + W[1] + W[2];
    let pos = 0;
    const field = (w: number, dflt: number) => {
      if (w === 0) return dflt;
      let v = 0;
      for (let i = 0; i < w; i++) v = v * 256 + data[pos++];
      return v;
    };
    for (let s = 0; s < index.length; s += 2) {
      for (let i = 0; i < index[s + 1]; i++) {
        if (pos + rowLen > data.length) p.fail("cross-reference stream is too short");
        const type = field(W[0], 1), f2 = field(W[1], 0), f3 = field(W[2], 0);
        const num = index[s] + i;
        if (type === 1) this.setIfMissing(num, { type: 1, offset: f2, gen: f3 });
        else if (type === 2) this.setIfMissing(num, { type: 2, stream: f2, index: f3 });
        else this.setIfMissing(num, { type: 0 });
      }
    }
    return dict;
  }

  async resolve(o: PdfObject | undefined): Promise<PdfObject | undefined> {
    return o instanceof PdfRef ? this.getObject(o.num) : o;
  }

  async getObject(num: number): Promise<PdfObject> {
    if (this.cache.has(num)) return this.cache.get(num)!;
    const e = this.entries.get(num);
    let result: PdfObject = null;
    if (e?.type === 1) result = await this.readBodyObject(num, e.offset);
    else if (e?.type === 2) result = await this.readCompressedObject(num, e.stream, e.index);
    this.cache.set(num, result);
    return result;
  }

  private async readBodyObject(num: number, offset: number): Promise<PdfObject> {
    const ind = new Parser(this.bytes, offset).parseIndirect();
    if (ind.num !== num) throw new PdfError("syntax", `xref points object ${num} at ${offset}, found ${ind.num}`);
    let obj = ind.obj;
    if (this.security && num !== this.encryptNum) obj = await this.security.decryptStrings(obj, num, ind.gen);
    if (ind.streamStart === null) return obj;
    const dict = obj as PdfDict;
    const length = await this.resolve(dict.get("Length"));
    if (typeof length !== "number") throw new PdfError("syntax", `stream ${num} has no valid /Length`);
    return new PdfStream(dict, this.bytes.subarray(ind.streamStart, ind.streamStart + length), num, ind.gen);
  }

  private async readCompressedObject(num: number, stmNum: number, index: number): Promise<PdfObject> {
    const stm = await this.getObject(stmNum);
    if (!(stm instanceof PdfStream)) throw new PdfError("syntax", `object stream ${stmNum} missing`);
    const data = await this.streamData(stm);
    const n = Number(stm.dict.get("N"));
    const first = Number(stm.dict.get("First"));
    const header = new Parser(data);
    for (let i = 0; i < n; i++) {
      const objNum = header.readInt();
      const off = header.readInt();
      // Strings inside object streams are not encrypted separately.
      if (i === index && objNum === num) return new Parser(data, first + off).parseObject();
    }
    throw new PdfError("syntax", `object ${num} not found in object stream ${stmNum}`);
  }

  /** Decrypted and decoded stream contents. */
  async streamData(stream: PdfStream): Promise<Uint8Array> {
    let raw = stream.raw;
    const type = stream.dict.get("Type");
    const skip = isName(type, "XRef") || (isName(type, "Metadata") && this.security?.encryptMetadata === false);
    if (this.security && !skip) raw = await this.security.decrypt(raw, stream.num, stream.gen, this.security.streams);
    return decodeStreamData(raw, stream.dict);
  }

  async catalog(): Promise<PdfDict> {
    const root = await this.resolve(this.trailer.get("Root"));
    if (!(root instanceof PdfDict)) throw new PdfError("syntax", "no document catalog");
    return root;
  }
}

