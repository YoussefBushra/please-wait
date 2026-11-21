// Stream filters. Only FlateDecode (with PNG predictors) is supported; anything
// else fails closed with a clear error instead of returning wrong bytes.
import { PdfDict, PdfError, PdfName, type PdfObject } from "./objects.ts";

async function pipe(data: Uint8Array, transform: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(transform);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export const inflate = (data: Uint8Array) => pipe(data, new DecompressionStream("deflate"));
export const deflate = (data: Uint8Array) => pipe(data, new CompressionStream("deflate"));

function asList(o: PdfObject | undefined): PdfObject[] {
  if (o === undefined || o === null) return [];
  return Array.isArray(o) ? o : [o];
}

export async function decodeStreamData(raw: Uint8Array, dict: PdfDict): Promise<Uint8Array> {
  const filters = asList(dict.get("Filter"));
  const params = asList(dict.get("DecodeParms"));
  let data = raw;
  for (let i = 0; i < filters.length; i++) {
    const f = filters[i];
    if (!(f instanceof PdfName)) throw new PdfError("unsupported", "filter is not a name");
    if (f.name !== "FlateDecode" && f.name !== "Fl") throw new PdfError("unsupported", `stream filter /${f.name} is not supported`);
    data = await inflate(data);
    const p = params[i];
    if (p instanceof PdfDict) data = applyPredictor(data, p);
  }
  return data;
}

function applyPredictor(data: Uint8Array, p: PdfDict): Uint8Array {
  const predictor = Number(p.get("Predictor") ?? 1);
  if (predictor === 1) return data;
  if (predictor < 10) throw new PdfError("unsupported", `TIFF predictor ${predictor} is not supported`);
  const colors = Number(p.get("Colors") ?? 1);
  const bpc = Number(p.get("BitsPerComponent") ?? 8);
  const columns = Number(p.get("Columns") ?? 1);
  const bpp = Math.max(1, Math.ceil((colors * bpc) / 8));
  const rowLen = Math.ceil((columns * colors * bpc) / 8);
  const rows = Math.floor(data.length / (rowLen + 1));
  const out = new Uint8Array(rows * rowLen);
  for (let r = 0; r < rows; r++) {
    const type = data[r * (rowLen + 1)];
    const src = r * (rowLen + 1) + 1;
    const dst = r * rowLen;
    for (let i = 0; i < rowLen; i++) {
      const raw = data[src + i];
      const left = i >= bpp ? out[dst + i - bpp] : 0;
      const up = r > 0 ? out[dst + i - rowLen] : 0;
      const upLeft = r > 0 && i >= bpp ? out[dst + i - rowLen - bpp] : 0;
      let v: number;
      switch (type) {
        case 0: v = raw; break;
        case 1: v = raw + left; break;
        case 2: v = raw + up; break;
        case 3: v = raw + ((left + up) >> 1); break;
        case 4: {
          const pa = Math.abs(up - upLeft), pb = Math.abs(left - upLeft), pc = Math.abs(left + up - 2 * upLeft);
          v = raw + (pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft);
          break;
        }
        default: throw new PdfError("syntax", `invalid PNG predictor row type ${type}`);
      }
      out[dst + i] = v & 0xff;
    }
  }
  return out;
}
