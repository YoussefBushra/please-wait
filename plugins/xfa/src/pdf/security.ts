// PDF Standard security handler, revisions 2-4 (RC4 40/128-bit and AESV2),
// opened with the user password (empty by default, as on IRCC forms).
// AES-256 (V5/R6) and other handlers fail closed for now.
import { md5 } from "../crypto/md5.ts";
import { rc4 } from "../crypto/rc4.ts";
import { PdfDict, PdfError, PdfName, PdfStream, PdfString, concat, isName, type PdfObject } from "./objects.ts";

const PAD = Uint8Array.from([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08,
  0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
]);

type Method = "aes" | "rc4" | "identity";

function bytesOf(o: PdfObject | undefined, what: string): Uint8Array {
  if (!(o instanceof PdfString)) throw new PdfError("syntax", `encryption dictionary has no ${what}`);
  return o.bytes;
}

function methodOf(dict: PdfDict, filterKey: "StmF" | "StrF"): Method {
  const name = dict.get(filterKey);
  if (!isName(name) || name.name === "Identity") return "identity";
  const cf = dict.get("CF");
  const entry = cf instanceof PdfDict ? cf.get(name.name) : undefined;
  const cfm = entry instanceof PdfDict ? entry.get("CFM") : undefined;
  if (isName(cfm, "AESV2")) return "aes";
  if (isName(cfm, "V2")) return "rc4";
  if (isName(cfm, "None")) return "identity";
  throw new PdfError("unsupported", `crypt filter method ${cfm instanceof PdfName ? "/" + cfm.name : "?"} is not supported`);
}

async function aesKey(key: Uint8Array, usage: KeyUsage) {
  return crypto.subtle.importKey("raw", key as BufferSource, { name: "AES-CBC" }, false, [usage]);
}

export class StandardSecurity {
  fileKey: Uint8Array;
  streams: Method;
  strings: Method;
  encryptMetadata: boolean;

  constructor(fileKey: Uint8Array, streams: Method, strings: Method, encryptMetadata: boolean) {
    this.fileKey = fileKey;
    this.streams = streams;
    this.strings = strings;
    this.encryptMetadata = encryptMetadata;
  }

  static open(dict: PdfDict, id0: Uint8Array, password = ""): StandardSecurity {
    if (!isName(dict.get("Filter"), "Standard")) throw new PdfError("unsupported", "only the Standard security handler is supported");
    const V = Number(dict.get("V") ?? 0);
    const R = Number(dict.get("R") ?? 0);
    if (V >= 5 || R >= 5) throw new PdfError("unsupported", "AES-256 encryption (V5/R6) is not supported yet");
    if (![1, 2, 4].includes(V) || ![2, 3, 4].includes(R)) throw new PdfError("unsupported", `encryption V${V}/R${R} is not supported`);

    let streams: Method = "rc4", strings: Method = "rc4", keyLen = 5;
    if (V === 2) keyLen = Number(dict.get("Length") ?? 40) / 8;
    if (V === 4) {
      streams = methodOf(dict, "StmF");
      strings = methodOf(dict, "StrF");
      keyLen = 16;
    }
    const encryptMetadata = dict.get("EncryptMetadata") !== false;
    const O = bytesOf(dict.get("O"), "/O").subarray(0, 32);
    const U = bytesOf(dict.get("U"), "/U");
    const P = Number(dict.get("P"));

    // Algorithm 2: file encryption key from the user password.
    const pw = new TextEncoder().encode(password).subarray(0, 32);
    const padded = concat([pw, PAD.subarray(0, 32 - pw.length)]);
    const p = new Uint8Array(4);
    new DataView(p.buffer).setInt32(0, P, true);
    const extra = R >= 4 && !encryptMetadata ? Uint8Array.from([0xff, 0xff, 0xff, 0xff]) : new Uint8Array(0);
    let h = md5(concat([padded, O, p, id0, extra]));
    if (R >= 3) for (let i = 0; i < 50; i++) h = md5(h.subarray(0, keyLen));
    const key = h.slice(0, keyLen);

    // Algorithms 4/5: check the key against /U before trusting it.
    let ok: boolean;
    if (R === 2) ok = equal(rc4(key, PAD), U.subarray(0, 32));
    else {
      let x = rc4(key, md5(concat([PAD, id0])));
      for (let i = 1; i <= 19; i++) x = rc4(key.map((b) => b ^ i), x);
      ok = equal(x, U.subarray(0, 16));
    }
    if (!ok) throw new PdfError("password", "this PDF needs a password to open");
    return new StandardSecurity(key, streams, strings, encryptMetadata);
  }

  objectKey(num: number, gen: number, aes: boolean): Uint8Array {
    const k = this.fileKey;
    const tail = [num & 0xff, (num >> 8) & 0xff, (num >> 16) & 0xff, gen & 0xff, (gen >> 8) & 0xff];
    const salt = aes ? [0x73, 0x41, 0x6c, 0x54] : [];
    return md5(concat([k, Uint8Array.from(tail), Uint8Array.from(salt)])).slice(0, Math.min(k.length + 5, 16));
  }

  async decrypt(data: Uint8Array, num: number, gen: number, method: Method): Promise<Uint8Array> {
    if (method === "identity") return data;
    if (method === "rc4") return rc4(this.objectKey(num, gen, false), data);
    if (data.length < 32 || data.length % 16) {
      if (data.length === 16 || data.length === 0) return new Uint8Array(0);
      throw new PdfError("syntax", `AES data for object ${num} has invalid length ${data.length}`);
    }
    const key = await aesKey(this.objectKey(num, gen, true), "decrypt");
    const plain = await crypto.subtle.decrypt({ name: "AES-CBC", iv: data.subarray(0, 16) as BufferSource }, key, data.subarray(16) as BufferSource);
    return new Uint8Array(plain);
  }

  async encrypt(data: Uint8Array, num: number, gen: number, method: Method): Promise<Uint8Array> {
    if (method === "identity") return data;
    if (method === "rc4") return rc4(this.objectKey(num, gen, false), data);
    const iv = crypto.getRandomValues(new Uint8Array(16));
    const key = await aesKey(this.objectKey(num, gen, true), "encrypt");
    const ct = await crypto.subtle.encrypt({ name: "AES-CBC", iv }, key, data as BufferSource);
    return concat([iv, new Uint8Array(ct)]);
  }

  /** Decrypts every string inside an object read directly from the file body. */
  async decryptStrings(obj: PdfObject, num: number, gen: number): Promise<PdfObject> {
    if (obj instanceof PdfString) return new PdfString(await this.decrypt(obj.bytes, num, gen, this.strings));
    if (Array.isArray(obj)) return Promise.all(obj.map((o) => this.decryptStrings(o, num, gen)));
    if (obj instanceof PdfDict) {
      // Signature /Contents strings are never encrypted (ISO 32000-1, 7.6.1).
      const isSignature = obj.get("ByteRange") !== undefined || isName(obj.get("Type"), "Sig") || isName(obj.get("Type"), "DocTimeStamp");
      const out = new PdfDict();
      for (const [k, v] of obj.entries) out.set(k, isSignature && k === "Contents" ? v : await this.decryptStrings(v, num, gen));
      return out;
    }
    if (obj instanceof PdfStream) throw new PdfError("syntax", "nested stream");
    return obj;
  }
}

function equal(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}
