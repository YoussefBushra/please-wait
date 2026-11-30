// prepare verb: validated answers → the original official PDF with values written back.
// Browser-compatible: Uint8Array, TextEncoder, crypto.subtle, CompressionStream only.
// Design §6.4. Fails closed at every step.
import { dataValue } from "../../../core/picture.ts";
import { evaluate, type ValueMap } from "../../../core/rule-engine.ts";
import { sha256Hex } from "../../../core/provenance.ts";
import type { InteractionModel } from "../../../core/schema.ts";
import { fillXfa } from "./fill.ts";
import { PdfError } from "./pdf/objects.ts";
import { verifyFill, type Check } from "./verify.ts";

export interface PrepareResult {
  pdf: Uint8Array;
  filename: string;
  checks: Check[];
}

export async function prepareXfa(
  original: Uint8Array,
  model: InteractionModel,
  values: ValueMap,
  opts: { now: Date },
): Promise<PrepareResult> {
  // 1. This must be the exact official file the model was mapped from.
  if ((await sha256Hex(original)) !== model.form.sha256) {
    throw new PdfError("form-mismatch", "this PDF is not the file the interaction model was built from");
  }

  // 2. Only known, writable fields.
  const fields = new Map(model.fields.map((f) => [f.somPath, f]));
  for (const key of Object.keys(values)) {
    const f = fields.get(key);
    if (!f) throw new PdfError("unknown-field", `no such field in the model: ${key}`);
    if (f.role === "derived" || !f.dataPath) throw new PdfError("derived-field", `field is not writable: ${key}`);
  }

  // 3. Defence in depth behind the UI gate: no blocking issue may remain.
  const evaluation = evaluate(model, values, { now: opts.now });
  const blocking = evaluation.issues.filter((i) => i.severity === "error");
  if (blocking.length) {
    throw new PdfError("invalid-values", `${blocking.length} issue(s) remain: ${blocking.map((i) => i.caption).join("; ")}`);
  }

  // 4. SOM path → data path, from the engine's values: answers in disabled fields are already
  //    dropped, and calculated parts (split dates) are added. Blank answers are not written.
  const dataValues: Record<string, string> = {};
  for (const [key, value] of Object.entries(evaluation.values)) {
    if (value === "") continue;
    const field = fields.get(key);
    if (!field || !field.dataPath) throw new PdfError("unknown-field", `engine produced a value for an unwritable field: ${key}`);
    if (field.role === "derived" && key in values) throw new PdfError("derived-field", `field is not writable: ${key}`);
    const written = dataValue(model.rules.filter((r) => r.somPath === key), value.trim());
    if (written === null) throw new PdfError("invalid-values", `${field.caption}: does not fit the form's format`);
    dataValues[field.dataPath] = written;
  }

  // 5. Write back as an incremental update, then verify before offering the file.
  const pdf = await fillXfa(original, dataValues);
  const checks = await verifyFill(original, pdf, dataValues);
  const failed = checks.filter((c) => !c.ok);
  if (failed.length) throw new PdfError("verify-failed", `export check failed: ${failed.map((c) => c.name).join("; ")}`);

  return { pdf, filename: filenameFor(model.form.formName, opts.now), checks };
}

/** "IMM 5257 E" + 2026-11-23 → "imm5257-filled-2026-11-23.pdf" (local time). */
export function filenameFor(formName: string, now: Date): string {
  const base = formName.toLowerCase().replace(/\s+e$/, "").replace(/[^a-z0-9]+/g, "");
  const p = (n: number) => String(n).padStart(2, "0");
  return `${base}-filled-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.pdf`;
}
