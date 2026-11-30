// Browser-side export: prepareXfa → Blob → download. No network, no storage.
import type { ValueMap } from "../../../core/rule-engine.ts";
import type { InteractionModel } from "../../../core/schema.ts";
import { sha256Hex } from "../../../core/provenance.ts";
import { prepareXfa } from "../../../plugins/xfa/src/prepare.ts";

export async function downloadFilled(
  original: Uint8Array,
  model: InteractionModel,
  values: ValueMap,
): Promise<{ filename: string; bytes: number; sha256: string }> {
  const { pdf, filename } = await prepareXfa(original, model, values, { now: new Date() });
  const url = URL.createObjectURL(new Blob([pdf.slice()], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return { filename, bytes: pdf.length, sha256: await sha256Hex(pdf) };
}
