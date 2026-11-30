// verify verb for the interaction model: re-derives everything the model claims about the
// official PDF and compares. Design §7. Browser-compatible, no node: imports.
import { sha256Hex } from "../../../core/provenance.ts";
import type { InteractionModel } from "../../../core/schema.ts";
import { parseXml } from "./datasets.ts";
import { extractFields } from "./map/fields.ts";
import { cutFunction } from "./map/js-tokens.ts";
import { mapSources } from "./map/sources.ts";
import { PdfDocument } from "./pdf/document.ts";
import type { Check } from "./verify.ts";
import { findPacket, packetText } from "./xfa.ts";

export async function verifyModel(pdf: Uint8Array, model: InteractionModel): Promise<Check[]> {
  const checks: Check[] = [];
  const push = (name: string, ok: boolean, detail: string) => checks.push({ name, ok, detail });

  push("PDF hash matches the model", (await sha256Hex(pdf)) === model.form.sha256, model.form.sha256.slice(0, 16));
  const doc = await PdfDocument.load(pdf);
  const template = await packetText(doc, await findPacket(doc, "template"));
  push("template hash matches the model", (await sha256Hex(template)) === model.form.templateSha256, model.form.templateSha256.slice(0, 16));

  // Fields: same set, same data paths and source hashes (P2.2).
  const fresh = new Map((await extractFields(template, model.form.scope)).map((f) => [f.somPath, f]));
  push("field set matches the template", fresh.size === model.fields.length && model.fields.every((f) => fresh.has(f.somPath)),
    `${model.fields.length} in model, ${fresh.size} in template`);
  for (const f of model.fields) {
    const t = fresh.get(f.somPath);
    if (!t) continue;
    if (t.dataPath !== f.dataPath) push(`dataPath ${f.somPath}`, false, `model ${f.dataPath}, template ${t.dataPath}`);
    if (t.sourceSha256 !== f.sourceSha256) push(`field source hash ${f.somPath}`, false, "template element changed");
  }

  // Rules from template sources: hash equals the recomputed source hash (P2.1).
  const { rules: srcRules, inert } = await mapSources(template, model.form.scope);
  const expected = new Map<string, string>();
  for (const r of srcRules) expected.set(`${r.somPath}|${r.eventOrElement}`, r.scriptHash);
  for (const i of inert) expected.set(`${i.somPath}|${i.eventOrElement}`, i.scriptHash);
  let bad = 0;
  const seen = new Map<string, string>();
  for (const r of model.rules) {
    const key = `${r.somPath}|${r.eventOrElement}`;
    const prior = seen.get(key);
    if (prior !== undefined && prior !== r.scriptHash) push(`duplicate source ${key}`, false, "same somPath and event with two hashes (P3.2)");
    seen.set(key, r.scriptHash);
    if (r.provenance.library?.length) continue; // reviewed rules: checked below
    const want = expected.get(key);
    if (want !== r.scriptHash) {
      bad++;
      push(`script hash ${key}`, false, want ? "differs from the template" : "no such source in the template");
    }
  }
  push("source rule hashes match the template", bad === 0, `${model.rules.length} rules`);

  // Reviewed rules: every cited library function still hashes the same.
  const root = parseXml(template).documentElement!;
  const objects = new Map(Array.from(root.getElementsByTagName("script")).filter((s) => s.getAttribute("name"))
    .map((s) => [s.getAttribute("name")!, s.textContent ?? ""]));
  const libCache = new Map<string, string | null>();
  let libBad = 0;
  for (const r of model.rules) {
    for (const l of r.provenance.library ?? []) {
      const k = `${l.object}.${l.fn}`;
      if (!libCache.has(k)) {
        const src = objects.get(l.object);
        let h: string | null = null;
        try { h = src === undefined ? null : await sha256Hex(cutFunction(src, l.fn)); } catch { h = null; }
        libCache.set(k, h);
      }
      if (libCache.get(k) !== l.fnHash && r.status === "supported") {
        libBad++;
        push(`library ${k} for ${r.id}`, false, "function changed since translation, but the rule is still supported");
      }
    }
  }
  push("reviewed library hashes match the template", libBad === 0, `${libCache.size} functions`);
  return checks;
}
