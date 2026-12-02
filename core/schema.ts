// Interaction model schema (TypeScript types) and runtime validator (parseModel).
// Erasable syntax only: no enums, no parameter properties.
// Design §3.

import { validatePrefill, type Prefill } from "./prefill.ts";

export const SCHEMA_VERSION = 1;

export type UiType =
  | "textEdit" | "checkButton" | "choiceList" | "picture" | "dateTimeEdit"
  | "button" | "barcode" | "numericEdit" | "signature" | "exclGroup";

export type RuleStatus = "supported" | "unsupported" | "needs-review";
export type RuleType = "required" | "format" | "range" | "cross-field" | "picture" | "calculate";
export type TranslationMethod = "deterministic" | "agent-assisted" | "manual";
export type Severity = "error" | "warning";
export type SourceKind = "script" | "picture" | "attribute" | "bindItems";
export type InertWhy = "empty" | "comments-only" | "ui-only" | "out-of-scope-target";

/** One structural or behavioural check reported by a plugin's verify or prepare verb. */
export interface Check {
  name: string;
  ok: boolean;
  detail: string;
}

export interface FormMetadata {
  formName: string;
  version: string;
  sha256: string;
  inspectedAt: string;
  mappedAt: string;
  templateSha256: string;
  scope: string[];
  schemaVersion: typeof SCHEMA_VERSION;
  /** Who owns the form the model quotes (necropolis-kit K11.6). */
  attribution?: Attribution;
}

/** Title, author and source of the original a model quotes (captions, labels, script excerpts). */
export interface Attribution { title: string; author: string; url: string; statement: string }

export interface Option { value: string; label: string }

export interface Field {
  somPath: string;
  dataPath: string;
  uiType: UiType;
  caption: string;
  required: boolean;
  maxChars: number | null;
  role: "input" | "derived";
  section: string;
  options?: Option[];
  pictures?: { edit?: string; display?: string; data?: string };
  sourceSha256: string;
}

export interface Provenance {
  sourceSomPath: string;
  sourceEvent: string;
  sourceKind: SourceKind;
  scriptHash: string;
  language?: "javascript" | "formcalc";
  library?: { object: string; fn: string; fnHash: string }[];
  translationMethod: TranslationMethod;
  /** Verbatim start of the source (at most 400 chars), shown on the review screen. */
  excerpt?: string;
  /** Tool or model that produced an agent-assisted translation. */
  translatedBy?: string;
  reviewed?: { by: string; at: string; file: string };
}

// ── Rule implementations (data, not code) ────────────────────────────────────

export type Ref = { field: string };
export type Operand = Ref | { literal: string } | { today: "date" | "year" };
export type Cond =
  | { op: "empty" | "notEmpty"; field: string }
  | { op: "equals" | "notEquals"; field: string; value: string }
  | { op: "in"; field: string; values: string[] }
  | { op: "matches"; field: string; source: string }
  | { op: "all" | "any"; of: Cond[] }
  | { op: "not"; cond: Cond };

export type PictureClause = { kind: "num"; width: number }
  | { kind: "date"; pattern: string }
  | { kind: "text"; mask: string }
  | { kind: "null" }
  | { kind: "currency"; symbol: string; grouping: boolean }
  | { kind: "alternatives"; clauses: PictureClause[] };

export type RuleImpl =
  | { kind: "required"; emptyValues: string[] }
  | { kind: "pattern"; source: string; flags: "" | "u" | "i" | "iu"; normalize?: "trim"; allowEmpty: true; name: string }
  | { kind: "range"; min?: Operand; max?: Operand; numeric: true; alsoAllow?: string }
  | { kind: "dayOfMonth"; year: Ref; month: Ref; alsoAllow?: string }
  | { kind: "dateCompare"; left: Ref; op: "<" | "<=" | ">" | ">="; right: Operand; format: string }
  | { kind: "requiredIf"; when: Cond; targets: string[] }
  | { kind: "enabledIf"; when: Cond; targets: string[]; clearWhenDisabled: boolean }
  | { kind: "notEqualFields"; fields: string[]; normalize: "trim-casefold" }
  | { kind: "picture"; role: "edit" | "display" | "data" | "validate"; clause: PictureClause }
  | { kind: "splitDate"; source: Ref; format: string; year: string; month: string; day: string }
  | { kind: "clearIf"; when: Cond; target: string }
  | { kind: "forbidIf"; when: Cond }
  | { kind: "datePartsCompare"; year: Ref; month: Ref; day: Ref; op: "<" | "<=" | ">" | ">="; right: { today: "date" } };

export interface Rule {
  id: string;
  somPath: string;
  eventOrElement: string;
  scriptHash: string;
  status: RuleStatus;
  ruleType: RuleType;
  severity: Severity;
  implementation: RuleImpl | null;
  reason?: string;
  message?: string;
  provenance: Provenance;
}

export interface InertSource {
  somPath: string;
  eventOrElement: string;
  scriptHash: string;
  why: InertWhy;
  detail?: string;
}

export interface Override {
  ruleId: string;
  scriptHash: string;
  by: string;
  at: string;
  note: string;
}

export interface InteractionModel {
  form: FormMetadata;
  fields: Field[];
  rules: Rule[];
  inert: InertSource[];
  dependencies: Record<string, string[]>;
  sections: { id: string; title: string; fields: string[] }[];
  overrides: Override[];
  containers: string[];
  /** Answers that may be copied from another form's filled file (necropolis-kit K9). */
  prefill?: Prefill[];
}

// ── Runtime validator ─────────────────────────────────────────────────────────

class ModelError extends Error {
  constructor(message: string) { super(message); this.name = "ModelError"; }
}

function fail(msg: string): never { throw new ModelError(msg); }

const HEX64 = /^[0-9a-f]{64}$/;

const KNOWN_UI_TYPES = new Set<UiType>([
  "textEdit", "checkButton", "choiceList", "picture", "dateTimeEdit",
  "button", "barcode", "numericEdit", "signature", "exclGroup",
]);
const KNOWN_STATUSES = new Set<RuleStatus>(["supported", "unsupported", "needs-review"]);
const KNOWN_RULE_TYPES = new Set<RuleType>([
  "required", "format", "range", "cross-field", "picture", "calculate",
]);
const KNOWN_IMPL_KINDS = new Set([
  "required", "pattern", "range", "dayOfMonth", "dateCompare",
  "requiredIf", "enabledIf", "notEqualFields", "picture", "splitDate", "clearIf",
  "forbidIf", "datePartsCompare",
]);

function checkRegex(source: string, path: string): void {
  if (source.length > 2048) fail(`${path}: regex too long (${source.length} chars, max 2048)`);
  if (/\\[1-9]/.test(source)) fail(`${path}: back-references are not allowed`);
  if (/\(\?<[=!]/.test(source)) fail(`${path}: lookbehind assertions are not allowed`);
  try { new RegExp(source); } catch (e) { fail(`${path}: invalid regex: ${(e as Error).message}`); }
}

function validateCond(c: Cond, path: string): void {
  if (c.op === "matches") checkRegex(c.source, `${path}.source`);
  else if (c.op === "all" || c.op === "any") c.of.forEach((x, i) => validateCond(x, `${path}.of[${i}]`));
  else if (c.op === "not") validateCond(c.cond, `${path}.cond`);
}

function validateImpl(impl: RuleImpl | null, path: string): void {
  if (impl === null) return; // callers check support status separately
  if (!KNOWN_IMPL_KINDS.has(impl.kind)) fail(`${path}.kind: unknown implementation kind "${impl.kind}"`);
  if ("when" in impl) validateCond(impl.when, `${path}.when`);
  if (impl.kind === "notEqualFields" && (impl.fields.length === 0 || impl.fields.length % 2 !== 0)) {
    fail(`${path}.fields: must be two halves of equal length`);
  }
  if (impl.kind === "pattern") {
    if (impl.source.length > 2048) fail(`${path}.source: too long (${impl.source.length} chars, max 2048)`);
    // Reject back-references (\1–\9) and lookbehind (?<=…) (?<!…)
    if (/\\[1-9]/.test(impl.source)) fail(`${path}.source: back-references are not allowed`);
    if (/\(\?<[=!]/.test(impl.source)) fail(`${path}.source: lookbehind assertions are not allowed`);
    // Try to compile it to catch other syntax errors early
    try { new RegExp(impl.source, impl.flags); } catch (e) { fail(`${path}.source: invalid regex: ${(e as Error).message}`); }
  }
}

/** Validate and return the model unchanged, or throw ModelError. */
export function parseModel(model: InteractionModel): InteractionModel {
  // Build the owner set: fields + containers (rules may attach to either)
  const owners = new Set<string>();

  for (let i = 0; i < model.fields.length; i++) {
    const f = model.fields[i];
    if (!f.somPath) fail(`fields[${i}].somPath is empty`);
    if (!HEX64.test(f.sourceSha256)) fail(`fields[${i}].sourceSha256: not a 64-hex SHA-256`);
    if (!KNOWN_UI_TYPES.has(f.uiType)) fail(`fields[${i}].uiType: unknown "${f.uiType}"`);
    owners.add(f.somPath);
  }

  for (let i = 0; i < (model.containers ?? []).length; i++) {
    const c = model.containers[i];
    if (!c) fail(`containers[${i}] is empty`);
    owners.add(c);
  }

  for (let i = 0; i < model.rules.length; i++) {
    const r = model.rules[i];
    const p = `rules[${i}]`;
    if (!owners.has(r.somPath)) fail(`${p}.somPath: "${r.somPath}" is not a field or container in this model`);
    if (!HEX64.test(r.scriptHash)) fail(`${p}.scriptHash: not a 64-hex SHA-256`);
    if (!KNOWN_STATUSES.has(r.status)) fail(`${p}.status: unknown status "${r.status}"`);
    if (!KNOWN_RULE_TYPES.has(r.ruleType)) fail(`${p}.ruleType: unknown ruleType "${r.ruleType}"`);
    if (r.status !== "supported" && !r.reason) {
      fail(`${p}: status "${r.status}" requires a reason`);
    }
    if (r.status === "supported" && r.implementation === null) {
      fail(`${p}: supported rule must have an implementation`);
    }
    if (r.implementation !== null) validateImpl(r.implementation, `${p}.implementation`);
  }

  const a = model.form.attribution;
  if (a !== undefined) {
    for (const k of ["title", "author", "url", "statement"] as const) if (typeof a[k] !== "string" || !a[k].trim()) fail(`form.attribution.${k} is empty`);
    if (!/^https:\/\//.test(a.url) || !a.statement.includes(a.url)) fail("form.attribution: statement must name the https URL of the copied version");
  }

  const inputs = new Set(model.fields.filter((f) => f.role === "input" && f.dataPath).map((f) => f.somPath));
  for (const [i, pf] of (model.prefill ?? []).entries()) {
    const bad = validatePrefill(pf, inputs, `prefill[${i}]`);
    if (bad) fail(bad);
  }

  return model;
}
