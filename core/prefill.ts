// Shared answers between forms (necropolis-kit K9). Plugin-agnostic: paths are opaque strings.
// The reviewed pairs file is developer-time source of truth; the model carries only the compiled
// Prefill (signed pairs, no captions or reasons). Browser-safe.
import type { Field, InteractionModel } from "./schema.ts";

/** A choice value cited by its verbatim option label in each form. */
export interface ValueEntry { from: string; fromLabel: string; to: string; toLabel: string }

export type SharedTransform =
  | { kind: "copy" }
  | { kind: "optionLabel" }
  | { kind: "dateParts" }
  | { kind: "values"; values: ValueEntry[] };

export interface FieldRef { somPath: string; caption: string }

export interface SharedPair {
  id: string;
  target: FieldRef;
  /** One source field, or three (YYYY, MM, DD) for dateParts. */
  from: FieldRef[];
  transform: SharedTransform;
  why: string;
}

export interface FormRef { form: string; version: string; model: string; templateSha256: string }

/** plugins/<tech>/shared/<source>-to-<target>.json */
export interface SharedFile {
  source: FormRef;
  target: FormRef;
  proposedBy: string;
  reviewed: { by: string; at: string } | null;
  pairs: SharedPair[];
  notMapped: { target: FieldRef; why: string }[];
}

export type PrefillTransform = { kind: "copy" } | { kind: "dateParts" } | { kind: "values"; values: Record<string, string> };

/** Runtime form, stored in the target model as `prefill`. */
export interface Prefill {
  file: string;
  sourceForm: string;
  sourceTemplateSha256: string;
  reviewedBy: string;
  pairs: { id: string; target: string; from: string[]; transform: PrefillTransform }[];
}

const ARITY: Record<SharedTransform["kind"], number> = { copy: 1, optionLabel: 1, dateParts: 3, values: 1 };
const TEXT_TARGETS = new Set(["textEdit"]);

/** Every citation must still match both models; any error stops `map`. */
export function checkShared(file: SharedFile, source: InteractionModel, target: InteractionModel): string[] {
  const errors: string[] = [];
  const err = (m: string) => errors.push(m);
  if (file.source.templateSha256 !== source.form.templateSha256) err(`source.templateSha256 does not match the ${source.form.formName} model`);
  if (file.target.templateSha256 !== target.form.templateSha256) err(`target.templateSha256 does not match the ${target.form.formName} model`);
  if (file.reviewed !== null && !(file.reviewed?.by && file.reviewed.at)) err("reviewed must be null or { by, at }");
  const cite = (model: InteractionModel, ref: FieldRef, where: string): Field | undefined => {
    const f = model.fields.find((x) => x.somPath === ref.somPath);
    if (!f) { err(`${where}: ${ref.somPath} is not a field of ${model.form.formName}`); return undefined; }
    if (f.caption !== ref.caption) err(`${where}: caption of ${ref.somPath} is "${f.caption}", cited "${ref.caption}"`);
    return f;
  };
  const targets = new Set<string>();
  const ids = new Set<string>();
  for (const p of file.pairs) {
    const at = `pair ${p.id}`;
    if (ids.has(p.id)) err(`${at}: duplicate id`);
    ids.add(p.id);
    if (!p.why?.trim()) err(`${at}: why is empty`);
    if (targets.has(p.target.somPath)) err(`${at}: target ${p.target.somPath} appears twice`);
    targets.add(p.target.somPath);
    const t = cite(target, p.target, at);
    if (t && (t.role !== "input" || !t.dataPath)) err(`${at}: target ${t.somPath} is not an input field`);
    const kind = p.transform?.kind;
    if (!(kind in ARITY)) { err(`${at}: unknown transform "${kind}"`); continue; }
    if (p.from.length !== ARITY[kind]) err(`${at}: ${kind} needs ${ARITY[kind]} source field(s), has ${p.from.length}`);
    const src = p.from.map((r) => cite(source, r, at));
    for (const s of src) if (s && !s.dataPath) err(`${at}: source ${s.somPath} has no data path`);
    const s0 = src[0];
    if (kind === "optionLabel") {
      if (s0 && !s0.options?.length) err(`${at}: optionLabel needs a choice source`);
      if (t && !TEXT_TARGETS.has(t.uiType)) err(`${at}: optionLabel needs a text target`);
    }
    if (kind === "dateParts" && t && t.uiType !== "dateTimeEdit") err(`${at}: dateParts needs a date target`);
    if (kind === "values" && p.transform.kind === "values") {
      if (!p.transform.values.length) err(`${at}: values table is empty`);
      const seen = new Set<string>();
      for (const v of p.transform.values) {
        if (seen.has(v.from)) err(`${at}: source value ${v.from} appears twice`);
        seen.add(v.from);
        const so = s0?.options?.find((o) => o.value === v.from);
        if (s0 && (!so || so.label !== v.fromLabel)) err(`${at}: source option ${v.from} "${v.fromLabel}" not in ${s0.somPath}`);
        const to = t?.options?.find((o) => o.value === v.to);
        if (t && (!to || to.label !== v.toLabel)) err(`${at}: target option ${v.to} "${v.toLabel}" not in ${t.somPath}`);
      }
    }
  }
  for (const n of file.notMapped) {
    if (targets.has(n.target.somPath)) err(`notMapped ${n.target.somPath} is also a pair target`);
    if (!n.why?.trim()) err(`notMapped ${n.target.somPath}: why is empty`);
    cite(target, n.target, `notMapped`);
  }
  return errors;
}

/** Signed pairs only: an unreviewed file compiles to nothing (K9.2). */
export function compileShared(file: SharedFile, path: string, source: InteractionModel): Prefill | null {
  if (!file.reviewed?.by) return null;
  const dataPath = (somPath: string) => source.fields.find((f) => f.somPath === somPath)!.dataPath;
  return {
    file: path,
    sourceForm: file.source.form,
    sourceTemplateSha256: file.source.templateSha256,
    reviewedBy: file.reviewed.by,
    pairs: file.pairs.map((p) => {
      const src = source.fields.find((f) => f.somPath === p.from[0].somPath)!;
      const transform: PrefillTransform =
        p.transform.kind === "values" ? { kind: "values", values: Object.fromEntries(p.transform.values.map((v) => [v.from, v.to])) }
        : p.transform.kind === "optionLabel" ? { kind: "values", values: Object.fromEntries(src.options!.map((o) => [o.value, o.label])) }
        : { kind: p.transform.kind };
      return { id: p.id, target: p.target.somPath, from: p.from.map((r) => dataPath(r.somPath)), transform };
    }),
  };
}

export type NotCopiedWhy = "no-match" | "bad-date" | "too-long";
export interface PrefillResult {
  /** Target somPath → value. */
  values: Record<string, string>;
  copied: string[];
  notCopied: { target: string; why: NotCopiedWhy }[];
}

/** `read` maps source data paths to the values found in the applicant's file. Empty answers are
 *  neither copied nor reported. */
export function applyPrefill(prefill: Prefill, read: Record<string, string>, target: InteractionModel): PrefillResult {
  const out: PrefillResult = { values: {}, copied: [], notCopied: [] };
  for (const p of prefill.pairs) {
    const vals = p.from.map((d) => (read[d] ?? "").trim());
    if (vals.every((v) => v === "")) continue;
    let value: string | null = null;
    let why: NotCopiedWhy = "no-match";
    const t = p.transform;
    if (t.kind === "copy") value = vals[0];
    else if (t.kind === "values") value = Object.hasOwn(t.values, vals[0]) ? t.values[vals[0]] : null;
    else if (/^\d{4}$/.test(vals[0]) && /^\d{2}$/.test(vals[1]) && /^\d{2}$/.test(vals[2])) value = `${vals[0]}-${vals[1]}-${vals[2]}`;
    else why = "bad-date";
    const max = target.fields.find((f) => f.somPath === p.target)?.maxChars;
    if (value !== null && max != null && value.length > max) { value = null; why = "too-long"; }
    if (value === null || value === "") out.notCopied.push({ target: p.target, why });
    else { out.values[p.target] = value; out.copied.push(p.target); }
  }
  return out;
}

/** Shape check for parseModel (the model is untrusted input at app start). */
export function validatePrefill(p: Prefill, fields: Set<string>, at: string): string | null {
  if (!p || typeof p.sourceTemplateSha256 !== "string" || !/^[0-9a-f]{64}$/.test(p.sourceTemplateSha256)) return `${at}.sourceTemplateSha256: not a 64-hex SHA-256`;
  if (!p.reviewedBy) return `${at}.reviewedBy is empty`;
  for (const [i, x] of (p.pairs ?? []).entries()) {
    if (!fields.has(x.target)) return `${at}.pairs[${i}].target: "${x.target}" is not a field in this model`;
    if (!Array.isArray(x.from) || !x.from.length || x.from.some((f) => typeof f !== "string" || !f)) return `${at}.pairs[${i}].from is invalid`;
    const k = x.transform?.kind;
    if (k !== "copy" && k !== "dateParts" && k !== "values") return `${at}.pairs[${i}].transform: unknown "${k}"`;
    if (k === "dateParts" && x.from.length !== 3) return `${at}.pairs[${i}]: dateParts needs 3 sources`;
  }
  return null;
}
