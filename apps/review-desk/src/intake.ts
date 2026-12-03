// Intake: which supported form a dropped file is, and the answers already in it. A blank
// official form is matched by its pinned SHA-256. A PDF filled by an incremental update (this
// app, or Adobe Reader's save) still starts with the untouched original, so the original is
// recovered by hashing each prefix that ends at an %%EOF, and the answers are read from the
// filled file's own XFA datasets. Browser-safe.
import { sha256Hex } from "../../../core/provenance.ts";
import type { InteractionModel } from "../../../core/schema.ts";
import { getDatasetValues } from "../../../plugins/xfa/src/datasets.ts";
import { PdfDocument } from "../../../plugins/xfa/src/pdf/document.ts";
import { findPacket, packetText } from "../../../plugins/xfa/src/xfa.ts";

export interface Intake { formIndex: number; original: Uint8Array; values: Record<string, string>; filled: boolean }

export async function identify(bytes: Uint8Array, models: InteractionModel[]): Promise<Intake | null> {
  const hash = await sha256Hex(bytes);
  const exact = models.findIndex((m) => m.form.sha256 === hash);
  if (exact >= 0) return { formIndex: exact, original: bytes, values: {}, filled: false };
  const original = await recoverOriginal(bytes, models);
  if (!original) return null;
  const model = models[original.formIndex];
  return { formIndex: original.formIndex, original: original.bytes, values: await readValues(bytes, model), filled: true };
}

async function recoverOriginal(bytes: Uint8Array, models: InteractionModel[]): Promise<{ formIndex: number; bytes: Uint8Array } | null> {
  const want = new Map(models.map((m, i) => [m.form.sha256, i]));
  const eof = [0x25, 0x25, 0x45, 0x4f, 0x46]; // %%EOF
  for (let i = 0; i + 5 <= bytes.length; i++) {
    if (bytes[i] !== 0x25 || !eof.every((b, k) => bytes[i + k] === b)) continue;
    for (const extra of [0, 1, 2]) {
      const end = i + 5 + extra;
      if (end >= bytes.length) continue; // the whole file is not a prefix of itself
      // A copy, not a view: core's sha256Hex hashes a view's whole underlying buffer.
      const idx = want.get(await sha256Hex(bytes.slice(0, end)));
      if (idx !== undefined) return { formIndex: idx, bytes: bytes.slice(0, end) };
    }
  }
  return null;
}

/** Answers in a filled PDF: the value at each input field's data path, keyed by SOM path. */
export async function readValues(pdf: Uint8Array, model: InteractionModel): Promise<Record<string, string>> {
  const doc = await PdfDocument.load(pdf);
  const datasets = await packetText(doc, await findPacket(doc, "datasets"));
  const inputs = model.fields.filter((f) => f.role === "input" && f.dataPath);
  const read = getDatasetValues(datasets, inputs.map((f) => f.dataPath));
  const out: Record<string, string> = {};
  for (const f of inputs) {
    const v = read[f.dataPath]?.trim();
    if (!v) continue;
    // A checkbox's off value and an unanswered choice are not answers.
    if (f.uiType === "checkButton" && v === f.options?.[1]?.value) continue;
    out[f.somPath] = v;
  }
  return out;
}
