// Structural verification of a filled form against its original.
import { getDatasetValue } from "./datasets.ts";
import { PdfDocument } from "./pdf/document.ts";
import { PdfDict } from "./pdf/objects.ts";
import { findPacket, packetText } from "./xfa.ts";

import type { Check } from "../../../core/schema.ts";
export type { Check };

export async function verifyFill(original: Uint8Array, filled: Uint8Array, values: Record<string, string>): Promise<Check[]> {
  const checks: Check[] = [];
  const prefix = filled.length > original.length && original.every((b, i) => filled[i] === b);
  checks.push({ name: "original bytes are an untouched prefix", ok: prefix, detail: `${original.length} -> ${filled.length} bytes` });

  const doc = await PdfDocument.load(filled);
  checks.push({ name: "latest revision is the appended update", ok: doc.startxref >= original.length, detail: `startxref ${doc.startxref}` });

  const perms = await doc.resolve((await doc.catalog()).get("Perms"));
  const ur3 = perms instanceof PdfDict ? await doc.resolve(perms.get("UR3")) : undefined;
  if (ur3 instanceof PdfDict) {
    const br = ((await doc.resolve(ur3.get("ByteRange"))) as number[]).map(Number);
    checks.push({ name: "UR3 usage-rights signature covers only original bytes", ok: br[2] + br[3] <= original.length, detail: `ByteRange [${br.join(" ")}]` });
  } else {
    checks.push({ name: "UR3 usage-rights signature", ok: true, detail: "form has none (nothing to preserve)" });
  }

  const xml = await packetText(doc, await findPacket(doc, "datasets"));
  for (const [path, want] of Object.entries(values)) {
    let got: string;
    try {
      got = getDatasetValue(xml, path);
    } catch (e) {
      got = `<${(e as Error).message}>`;
    }
    checks.push({ name: `datasets ${path}`, ok: got === want, detail: JSON.stringify(got) });
  }
  return checks;
}
