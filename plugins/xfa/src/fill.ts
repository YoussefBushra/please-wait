// Fill an XFA form by appending an incremental update that replaces only the
// datasets packet. This mirrors how Adobe Reader saves a filled form, which is
// what the UR3 usage-rights signature (Form: FillIn) permits.
import { setDatasetValues } from "./datasets.ts";
import { PdfDocument } from "./pdf/document.ts";
import { deflate } from "./pdf/filters.ts";
import { PdfDict, PdfError, PdfName } from "./pdf/objects.ts";
import { appendIncrementalUpdate } from "./pdf/writer.ts";
import { findPacket, packetText } from "./xfa.ts";

// Encoding-related keys are rewritten; everything else (e.g. /Type) is kept.
const DROPPED_KEYS = new Set(["Length", "Filter", "DecodeParms", "DL", "F", "FFilter", "FDecodeParms"]);

export async function fillXfa(original: Uint8Array, values: Record<string, string>): Promise<Uint8Array> {
  const doc = await PdfDocument.load(original);
  const datasets = await findPacket(doc, "datasets");
  if (!datasets.ref) throw new PdfError("unsupported", "datasets packet is not an indirect object");
  const xml = setDatasetValues(await packetText(doc, datasets), values);
  const dict = new PdfDict();
  for (const [k, v] of datasets.stream.dict.entries) if (!DROPPED_KEYS.has(k)) dict.set(k, v);
  dict.set("Filter", new PdfName("FlateDecode"));
  return appendIncrementalUpdate(doc, [
    { num: datasets.ref.num, gen: datasets.ref.gen, dict, data: await deflate(new TextEncoder().encode(xml)) },
  ]);
}
