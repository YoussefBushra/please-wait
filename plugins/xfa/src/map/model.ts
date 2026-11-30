// map verb: PDF bytes → InteractionModel. Design §4. Browser-compatible, no node: imports.
import { sha256Hex } from "../../../../core/provenance.ts";
import { SCHEMA_VERSION, type InteractionModel } from "../../../../core/schema.ts";
import { PdfDocument } from "../pdf/document.ts";
import { findPacket, packetText } from "../xfa.ts";
import { buildDependencies } from "./dependencies.ts";
import { extractFields } from "./fields.ts";
import { parseXml } from "../datasets.ts";
import { bindReviewed, type ReviewedFile } from "./reviewed.ts";
import { mapSources } from "./sources.ts";

export interface MapOptions {
  scope: string[];
  /** Taken from the caller, never guessed from the PDF. */
  formName: string;
  version: string;
  /** ISO 8601. Tests pass a fixed value so output is byte-stable. */
  now: string;
  /** Reviewed translation files with their repo paths, read by the caller. */
  reviewed?: { file: string; data: ReviewedFile }[];
}

export async function buildModel(pdf: Uint8Array, opts: MapOptions): Promise<InteractionModel> {
  const doc = await PdfDocument.load(pdf);
  const template = await packetText(doc, await findPacket(doc, "template"));
  const fields = await extractFields(template, opts.scope);
  const { rules, inert, containers } = await mapSources(template, opts.scope);
  const root = parseXml(template).documentElement!;
  const fieldPaths = new Set(fields.map((f) => f.somPath));
  for (const { file, data } of opts.reviewed ?? []) {
    for (const r of await bindReviewed(root, data, file)) {
      // Rules for other pages are not part of this model. Inside the scope, an owner that is not
      // a field means the reviewed file and the template disagree.
      const inScope = opts.scope.some((p) => r.somPath === p || r.somPath.startsWith(p + "."));
      if (!inScope) continue;
      if (!fieldPaths.has(r.somPath)) throw new Error(`reviewed rule ${r.id}: owner ${r.somPath} is not a field`);
      rules.push(r);
    }
  }

  const sections: InteractionModel["sections"] = [];
  for (const f of fields) {
    let s = sections.find((x) => x.id === f.section);
    if (!s) sections.push((s = { id: f.section, title: f.section, fields: [] }));
    s.fields.push(f.somPath);
  }

  return {
    form: {
      formName: opts.formName,
      version: opts.version,
      sha256: await sha256Hex(pdf),
      inspectedAt: opts.now,
      mappedAt: opts.now,
      templateSha256: await sha256Hex(template),
      scope: opts.scope,
      schemaVersion: SCHEMA_VERSION,
    },
    fields,
    rules,
    inert,
    dependencies: buildDependencies({ rules }),
    sections,
    overrides: [],
    containers,
  };
}

/** JSON with sorted object keys, so equal models give equal bytes. */
export function stableStringify(value: unknown): string {
  const sort = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sort);
    if (v && typeof v === "object") {
      return Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, x]) => [k, sort(x)]));
    }
    return v;
  };
  return JSON.stringify(sort(value), null, 2) + "\n";
}
