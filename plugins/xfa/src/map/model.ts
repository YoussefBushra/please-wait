// map verb: PDF bytes → InteractionModel. Design §4. Browser-compatible, no node: imports.
import { assignSteps, type MapOptions as CoreMapOptions } from "../../../../core/plugin.ts";
import { sha256Hex } from "../../../../core/provenance.ts";
import { SCHEMA_VERSION, type InteractionModel } from "../../../../core/schema.ts";
import { PdfDocument } from "../pdf/document.ts";
import { findPacket, packetText } from "../xfa.ts";
import { buildDependencies } from "./dependencies.ts";
import { extractFields } from "./fields.ts";
import { getDatasetValue, parseXml } from "../datasets.ts";
import { bindReviewed, type ReviewedFile } from "./reviewed.ts";
import { mapSources } from "./sources.ts";

export interface MapOptions extends Omit<CoreMapOptions, "reviewed"> {
  /** Reviewed translation files with their repo paths, read by the caller. */
  reviewed?: { file: string; data: ReviewedFile }[];
}

export async function buildModel(pdf: Uint8Array, opts: MapOptions): Promise<InteractionModel> {
  const doc = await PdfDocument.load(pdf);
  const template = await packetText(doc, await findPacket(doc, "template"));
  const fields = await extractFields(template, opts.scope);
  // Every data path must exist in the form's own datasets: a path that does not would make
  // prepare fail on the applicant's phone, so fail here, at developer time, instead.
  const datasets = await packetText(doc, await findPacket(doc, "datasets"));
  const missing = fields.filter((f) => f.dataPath && !hasDataPath(datasets, f.dataPath)).map((f) => f.dataPath);
  if (missing.length) throw new Error(`data paths not in the datasets packet: ${missing.slice(0, 5).join(", ")}${missing.length > 5 ? ` (+${missing.length - 5})` : ""}`);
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

  const sections: InteractionModel["sections"] = assignSteps(
    fields.map((f) => f.somPath),
    opts.steps,
    (p) => fields.find((f) => f.somPath === p)!.section,
  );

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
      ...(opts.attribution ? { attribution: opts.attribution } : {}),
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

export { stableStringify } from "../../../../core/json.ts";

function hasDataPath(xml: string, path: string): boolean {
  try {
    getDatasetValue(xml, path);
    return true;
  } catch {
    return false;
  }
}
