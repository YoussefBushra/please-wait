// Reads answers out of another form's filled PDF for shared answers (necropolis-kit K9.1).
// Read-only and in memory: the file is the applicant's own, chosen in the browser, never stored.
import type { Prefill } from "../../../core/prefill.ts";
import { sha256Hex } from "../../../core/provenance.ts";
import { getDatasetValues } from "./datasets.ts";
import { PdfDocument } from "./pdf/document.ts";
import { PdfError } from "./pdf/objects.ts";
import { findPacket, packetText } from "./xfa.ts";

export async function readAnswers(pdf: Uint8Array, prefill: Prefill): Promise<Record<string, string>> {
  let doc: PdfDocument;
  try {
    doc = await PdfDocument.load(pdf);
  } catch {
    throw new PdfError("form-mismatch", `not a readable ${prefill.sourceForm} PDF`);
  }
  // The template is never changed by filling, so its hash identifies the form and version.
  const template = await packetText(doc, await findPacket(doc, "template")).catch(() => "");
  if ((await sha256Hex(template)) !== prefill.sourceTemplateSha256) {
    throw new PdfError("form-mismatch", `not the ${prefill.sourceForm} version these answers are mapped from`);
  }
  const datasets = await packetText(doc, await findPacket(doc, "datasets"));
  return getDatasetValues(datasets, [...new Set(prefill.pairs.flatMap((p) => p.from))]);
}
