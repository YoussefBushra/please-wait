// Tokenizer and object parser for PDF syntax (ISO 32000-1, section 7.3).
import { PdfDict, PdfError, PdfName, PdfRef, PdfString, latin1, type PdfObject } from "./objects.ts";

const isWs = (c: number) => c === 0 || c === 9 || c === 10 || c === 12 || c === 13 || c === 32;
const isDelim = (c: number) =>
  c === 0x28 || c === 0x29 || c === 0x3c || c === 0x3e || c === 0x5b || c === 0x5d ||
  c === 0x7b || c === 0x7d || c === 0x2f || c === 0x25;
export const isRegular = (c: number) => !isWs(c) && !isDelim(c);

const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)$/;
const INTEGER = /^\d+$/;

export interface IndirectObject {
  num: number;
  gen: number;
  obj: PdfObject;
  /** Offset of the first stream data byte when the object is a stream. */
  streamStart: number | null;
}

export class Parser {
  buf: Uint8Array;
  pos: number;

  constructor(buf: Uint8Array, pos = 0) {
    this.buf = buf;
    this.pos = pos;
  }

  fail(message: string): never {
    throw new PdfError("syntax", `${message} at byte ${this.pos}`);
  }

  skipWs(): void {
    const { buf } = this;
    while (this.pos < buf.length) {
      const c = buf[this.pos];
      if (isWs(c)) this.pos++;
      else if (c === 0x25) {
        while (this.pos < buf.length && buf[this.pos] !== 10 && buf[this.pos] !== 13) this.pos++;
      } else break;
    }
  }

  readRegular(): string {
    const start = this.pos;
    while (this.pos < this.buf.length && isRegular(this.buf[this.pos])) this.pos++;
    return latin1(this.buf.subarray(start, this.pos));
  }

  readKeyword(): string {
    this.skipWs();
    return this.readRegular();
  }

  readInt(): number {
    const t = this.readKeyword();
    if (!INTEGER.test(t)) this.fail(`expected integer, got ${JSON.stringify(t)}`);
    return Number(t);
  }

  /** True (and consumes it) when the next keyword is `kw`; otherwise leaves the position unchanged. */
  acceptKeyword(kw: string): boolean {
    const save = this.pos;
    if (this.readKeyword() === kw) return true;
    this.pos = save;
    return false;
  }

  parseObject(): PdfObject {
    this.skipWs();
    const { buf } = this;
    if (this.pos >= buf.length) this.fail("unexpected end of data");
    const c = buf[this.pos];
    if (c === 0x2f) {
      this.pos++;
      return new PdfName(decodeName(this.readRegular()));
    }
    if (c === 0x28) return this.parseLiteralString();
    if (c === 0x3c) {
      if (buf[this.pos + 1] === 0x3c) return this.parseDict();
      return this.parseHexString();
    }
    if (c === 0x5b) {
      this.pos++;
      const arr: PdfObject[] = [];
      for (;;) {
        this.skipWs();
        if (this.pos >= buf.length) this.fail("unterminated array");
        if (buf[this.pos] === 0x5d) {
          this.pos++;
          return arr;
        }
        arr.push(this.parseObject());
      }
    }
    const tok = this.readRegular();
    if (tok === "") this.fail(`unexpected character ${JSON.stringify(String.fromCharCode(c))}`);
    if (NUMBER.test(tok)) {
      if (INTEGER.test(tok)) {
        // Lookahead for an indirect reference: "num gen R".
        const save = this.pos;
        this.skipWs();
        const gen = this.readRegular();
        if (INTEGER.test(gen)) {
          this.skipWs();
          if (buf[this.pos] === 0x52 && (this.pos + 1 >= buf.length || !isRegular(buf[this.pos + 1]))) {
            this.pos++;
            return new PdfRef(Number(tok), Number(gen));
          }
        }
        this.pos = save;
      }
      return Number(tok);
    }
    if (tok === "true") return true;
    if (tok === "false") return false;
    if (tok === "null") return null;
    this.fail(`unexpected keyword ${JSON.stringify(tok)}`);
  }

  parseDict(): PdfDict {
    this.pos += 2;
    const dict = new PdfDict();
    const { buf } = this;
    for (;;) {
      this.skipWs();
      if (this.pos >= buf.length) this.fail("unterminated dictionary");
      if (buf[this.pos] === 0x3e && buf[this.pos + 1] === 0x3e) {
        this.pos += 2;
        return dict;
      }
      const key = this.parseObject();
      if (!(key instanceof PdfName)) this.fail("dictionary key is not a name");
      dict.set(key.name, this.parseObject());
    }
  }

  parseLiteralString(): PdfString {
    const { buf } = this;
    this.pos++;
    const out: number[] = [];
    let depth = 1;
    while (this.pos < buf.length) {
      const c = buf[this.pos++];
      if (c === 0x5c) {
        const n = buf[this.pos++];
        const simple: Record<number, number> = { 0x6e: 10, 0x72: 13, 0x74: 9, 0x62: 8, 0x66: 12 };
        if (n in simple) out.push(simple[n]);
        else if (n === 13) {
          if (buf[this.pos] === 10) this.pos++;
        } else if (n === 10) {
          // line continuation
        } else if (n >= 0x30 && n <= 0x37) {
          let v = n - 0x30;
          for (let k = 0; k < 2 && buf[this.pos] >= 0x30 && buf[this.pos] <= 0x37; k++) v = v * 8 + (buf[this.pos++] - 0x30);
          out.push(v & 0xff);
        } else out.push(n);
      } else if (c === 0x28) {
        depth++;
        out.push(c);
      } else if (c === 0x29) {
        if (--depth === 0) return new PdfString(Uint8Array.from(out));
        out.push(c);
      } else out.push(c);
    }
    this.fail("unterminated string");
  }

  parseHexString(): PdfString {
    const { buf } = this;
    this.pos++;
    let hex = "";
    while (this.pos < buf.length && buf[this.pos] !== 0x3e) {
      const c = buf[this.pos++];
      if (!isWs(c)) hex += String.fromCharCode(c);
    }
    if (this.pos >= buf.length) this.fail("unterminated hex string");
    this.pos++;
    if (!/^[0-9a-fA-F]*$/.test(hex)) this.fail("invalid hex string");
    if (hex.length % 2) hex += "0";
    const out = new Uint8Array(hex.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    return new PdfString(out);
  }

  /** Parses "num gen obj <object> [stream]" at the current position. */
  parseIndirect(): IndirectObject {
    const num = this.readInt();
    const gen = this.readInt();
    if (this.readKeyword() !== "obj") this.fail("expected 'obj'");
    const obj = this.parseObject();
    let streamStart: number | null = null;
    if (obj instanceof PdfDict && this.acceptKeyword("stream")) {
      if (this.buf[this.pos] === 13) this.pos++;
      if (this.buf[this.pos] === 10) this.pos++;
      streamStart = this.pos;
    }
    return { num, gen, obj, streamStart };
  }
}

function decodeName(raw: string): string {
  return raw.replace(/#([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
}
