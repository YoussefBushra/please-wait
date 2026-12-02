// The contract every revival plugin implements (necropolis-kit design §2).
// core/ never imports a plugin; apps wire one in.
import type { Prefill } from "./prefill.ts";
import type { ValueMap } from "./rule-engine.ts";
import type { Attribution, Check, InteractionModel } from "./schema.ts";

export interface StepSpec {
  id: string;
  title: string;
  /** Fields whose path starts with one of these go to this step. */
  prefixes?: string[];
  /** Exact field paths. */
  fields?: string[];
}

export interface MapOptions {
  /** Path prefixes to map (e.g. pages). Plugins define the path syntax. */
  scope: string[];
  /** Taken from the caller, never guessed from the file. */
  formName: string;
  version: string;
  /** ISO 8601. Tests pass a fixed value so output is byte-stable. */
  now: string;
  /** Presentation data: how fields are grouped into steps. */
  steps?: StepSpec[];
  /** Who owns the original (copied into form.attribution, necropolis-kit K11.6). */
  attribution?: Attribution;
  /** Reviewed translation files (plugin-specific shape) with their repo paths. */
  reviewed?: { file: string; data: unknown }[];
}

export interface Prepared {
  bytes: Uint8Array;
  filename: string;
  checks: Check[];
}

export interface RevivalPlugin<Inspection = unknown> {
  /** Short id, e.g. "xfa". */
  id: string;
  /** Human name of the revived technology. */
  technology: string;
  /** Extension and MIME type of files this plugin writes. */
  file: { extension: string; mime: string };
  inspect(original: Uint8Array): Promise<Inspection>;
  map(original: Uint8Array, opts: MapOptions): Promise<InteractionModel>;
  verify(original: Uint8Array, filled: Uint8Array, model: InteractionModel, values: ValueMap): Promise<Check[]>;
  prepare(original: Uint8Array, model: InteractionModel, values: ValueMap, opts: { now: Date }): Promise<Prepared>;
}

/** What an app needs at runtime: the browser-side verb, and optionally a reader of another
 *  form's filled file for shared answers (necropolis-kit K9). `readAnswers` returns the value at
 *  each data path it finds, and throws when the file is not the prefill's source form. */
export type RuntimePlugin = Pick<RevivalPlugin, "id" | "technology" | "file" | "prepare"> & {
  readAnswers?(file: Uint8Array, prefill: Prefill): Promise<Record<string, string>>;
};

/** Apply step specs to fields, in field order within each step; uncovered fields go to "other". */
export function assignSteps(
  fieldPaths: string[],
  steps: StepSpec[] | undefined,
  fallback: (path: string) => string,
): { id: string; title: string; fields: string[] }[] {
  if (!steps?.length) {
    const out: { id: string; title: string; fields: string[] }[] = [];
    for (const p of fieldPaths) {
      const id = fallback(p);
      let s = out.find((x) => x.id === id);
      if (!s) out.push((s = { id, title: id, fields: [] }));
      s.fields.push(p);
    }
    return out;
  }
  const out = steps.map((s) => ({ id: s.id, title: s.title, fields: [] as string[] }));
  const other = { id: "other", title: "Other fields", fields: [] as string[] };
  for (const p of fieldPaths) {
    let i = steps.findIndex((s) => s.fields?.includes(p));
    if (i < 0) i = steps.findIndex((s) => s.prefixes?.some((x) => p.startsWith(x)));
    (i >= 0 ? out[i] : other).fields.push(p);
  }
  return [...out, other].filter((s) => s.fields.length > 0);
}
