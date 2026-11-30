// Browser-side export: the plugin's prepare → Blob → download. No network, no storage.
import { sha256Hex } from "../provenance.ts";
import type { RuntimePlugin } from "../plugin.ts";
import type { ValueMap } from "../rule-engine.ts";
import type { InteractionModel } from "../schema.ts";

export async function downloadFilled(
  plugin: RuntimePlugin,
  original: Uint8Array,
  model: InteractionModel,
  values: ValueMap,
): Promise<{ filename: string; bytes: number; sha256: string }> {
  const { bytes, filename } = await plugin.prepare(original, model, values, { now: new Date() });
  const url = URL.createObjectURL(new Blob([bytes.slice()], { type: plugin.file.mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return { filename, bytes: bytes.length, sha256: await sha256Hex(bytes) };
}
