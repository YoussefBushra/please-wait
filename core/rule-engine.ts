// Client-side rule engine: load gate, status gate, enable state, calculations, validation.
// Pure and deterministic: no I/O, no clock reads, no randomness. Design §5.
// Fail closed: a supported rule the engine cannot run throws instead of passing.
import { matchPicture } from "./picture.ts";
import type { Cond, Field, InteractionModel, PictureClause, Rule, RuleImpl, Severity } from "./schema.ts";

export type ValueMap = Record<string, string>;

export interface EngineOptions { now: Date }
export interface Issue {
  ruleId: string;
  somPath: string;
  caption: string;
  severity: Severity;
  code: string;
  message: string;
}
export interface SkippedRule { rule: Rule; fieldFilled: boolean }
export interface FieldState { enabled: boolean; required: boolean }
export interface Evaluation {
  values: ValueMap;
  issues: Issue[];
  skipped: SkippedRule[];
  fieldState: Record<string, FieldState>;
}

export type EngineErrorCode = "unknown-rule" | "unimplemented-rule";

export class EngineError extends Error {
  code: EngineErrorCode;
  constructor(code: EngineErrorCode, message: string) {
    super(message);
    this.name = "EngineError";
    this.code = code;
  }
}

const KNOWN_KINDS = new Set([
  "required", "pattern", "range", "dayOfMonth", "dateCompare",
  "requiredIf", "enabledIf", "notEqualFields", "picture", "splitDate", "clearIf",
]);

export function evaluate(model: InteractionModel, input: ValueMap, opts: EngineOptions): Evaluation {
  const fieldByPath = new Map(model.fields.map((f) => [f.somPath, f]));
  const owners = new Set<string>([...fieldByPath.keys(), ...model.containers]);
  const needField = (r: Rule, path: string, what: string): Field => {
    const f = fieldByPath.get(path);
    if (!f) throw new EngineError("unknown-rule", `rule ${r.id}: ${what} ${path} is not a field`);
    return f;
  };

  // 1. Load gate.
  for (const r of model.rules) {
    if (!owners.has(r.somPath)) throw new EngineError("unknown-rule", `rule ${r.id}: unknown owner ${r.somPath}`);
    if (r.implementation && !KNOWN_KINDS.has(r.implementation.kind)) {
      throw new EngineError("unknown-rule", `rule ${r.id}: unknown kind ${String(r.implementation.kind)}`);
    }
  }

  // 2. Status gate.
  const overridden = (r: Rule) => model.overrides.some((o) => o.ruleId === r.id && o.scriptHash === r.scriptHash);
  const active: Rule[] = [];
  const skipped: SkippedRule[] = [];
  for (const r of model.rules) {
    const runs = r.status === "supported" || (r.status === "needs-review" && overridden(r));
    if (runs && r.implementation) active.push(r);
    else skipped.push({ rule: r, fieldFilled: fieldByPath.has(r.somPath) && (input[r.somPath] ?? "").trim() !== "" });
  }
  for (const r of active) {
    const k = r.implementation!.kind;
    if (!IMPLEMENTED.has(k)) throw new EngineError("unimplemented-rule", `rule ${r.id}: engine cannot run "${k}" yet`);
  }

  // 3. Enable state, to a fixed point. A disabled field reads as empty in every condition.
  const enabled = new Map<string, boolean>(model.fields.map((f) => [f.somPath, true]));
  const gates = active.filter((r) => r.implementation!.kind === "enabledIf");
  for (const r of gates) {
    const impl = r.implementation as Extract<RuleImpl, { kind: "enabledIf" }>;
    for (const t of impl.targets) needField(r, t, "target");
  }
  const read = (path: string) => (enabled.get(path) === false ? "" : (input[path] ?? "").trim());
  for (let pass = 0, changed = true; changed; pass++) {
    if (pass > gates.length + 1) throw new EngineError("unknown-rule", "enabledIf rules do not settle (cycle)");
    changed = false;
    const next = new Map<string, boolean>(model.fields.map((f) => [f.somPath, true]));
    for (const r of gates) {
      const impl = r.implementation as Extract<RuleImpl, { kind: "enabledIf" }>;
      if (!test(impl.when, read)) for (const t of impl.targets) next.set(t, false);
    }
    for (const [k, v] of next) if (enabled.get(k) !== v) { enabled.set(k, v); changed = true; }
  }
  const cleared = new Set<string>();
  for (const r of gates) {
    const impl = r.implementation as Extract<RuleImpl, { kind: "enabledIf" }>;
    if (impl.clearWhenDisabled) for (const t of impl.targets) if (!enabled.get(t)) cleared.add(t);
  }
  const values: ValueMap = {};
  for (const [k, v] of Object.entries(input)) if (!cleared.has(k)) values[k] = v;

  // 4. Calculations: only into derived fields.
  for (const r of active) {
    const impl = r.implementation!;
    if (impl.kind !== "splitDate") continue;
    const parts = [impl.year, impl.month, impl.day];
    for (const p of parts) {
      if (needField(r, p, "output").role !== "derived") throw new EngineError("unknown-rule", `rule ${r.id}: output ${p} is not a derived field`);
    }
    const iso = enabled.get(impl.source.field) === false ? null : normaliseDate(model, impl.source.field, values[impl.source.field] ?? "", impl.format);
    const [y, m, d] = iso ? iso.split("-") : ["", "", ""];
    values[impl.year] = y;
    values[impl.month] = m;
    values[impl.day] = d;
  }

  // 5. Validation. Disabled fields are not checked.
  const issues: Issue[] = [];
  // Dynamic requiredness (requiredIf) adds to the static nullTest flag.
  const requiredBy = new Map<string, Rule>();
  for (const r of active) {
    const impl = r.implementation!;
    if (impl.kind !== "requiredIf") continue;
    for (const t of impl.targets) needField(r, t, "target");
    if (test(impl.when, read)) for (const t of impl.targets) if (!requiredBy.has(t)) requiredBy.set(t, r);
  }
  for (const [t, r] of requiredBy) {
    const f = fieldByPath.get(t)!;
    if (enabled.get(t) === false || f.role === "derived" || f.required) continue; // static rule reports it
    if ((values[t] ?? "").trim() === "") {
      issues.push({ ruleId: r.id, somPath: t, caption: f.caption, severity: r.severity, code: "required",
        message: `${f.caption} is required` });
    }
  }
  const today = localIsoDate(opts.now);
  for (const r of active) {
    const impl = r.implementation!;
    if (impl.kind === "enabledIf" || impl.kind === "splitDate" || impl.kind === "requiredIf") continue;
    const field = needField(r, r.somPath, "owner");
    if (enabled.get(field.somPath) === false) continue;
    const issue = (code: string, fallback: string) => issues.push({
      ruleId: r.id, somPath: r.somPath, caption: field.caption, severity: r.severity, code,
      message: r.message ?? fallback,
    });
    const value = (values[r.somPath] ?? "").trim();

    if (impl.kind === "required") {
      // A derived field is set by a script, not by the applicant: nothing to ask them for.
      if (field.role === "derived") continue;
      if (impl.emptyValues.includes(value)) issue("required", `${field.caption} is required`);
    } else if (impl.kind === "picture") {
      if (impl.role === "display" || field.role === "derived" || value === "") continue;
      // A data picture applies to the value after the edit picture has normalised it.
      const edit = editPicture(model, r.somPath);
      const candidate = impl.role === "data" && edit ? matchPicture(edit, value) : value;
      if (candidate === null || matchPicture(impl.clause, candidate) === null) {
        issue("picture", `${field.caption}: this does not match the format the form expects`);
      }
    } else if (impl.kind === "pattern") {
      if (field.role === "derived") continue;
      const v = impl.normalize === "trim" ? value : (values[r.somPath] ?? "");
      if (v === "" && impl.allowEmpty) continue; // emptiness is the required rule's business
      if (!new RegExp(impl.source, impl.flags).test(v)) issue("pattern", `${field.caption}: contains characters the form does not accept`);
    } else if (impl.kind === "dateCompare") {
      const leftField = impl.left.field;
      if (enabled.get(leftField) === false) continue;
      const left = normaliseDate(model, leftField, (values[leftField] ?? "").trim(), impl.format);
      let right: string | null;
      if ("today" in impl.right) right = today;
      else if ("field" in impl.right) {
        needField(r, impl.right.field, "operand");
        right = enabled.get(impl.right.field) === false ? null
          : normaliseDate(model, impl.right.field, (values[impl.right.field] ?? "").trim(), impl.format);
      } else right = impl.right.literal;
      // Empty or malformed dates are the required and picture rules' business.
      if (left === null || right === null) continue;
      if (!compare(left, impl.op, right)) issue("dateCompare", `${field.caption}: date is out of range`);
    }
  }

  const fieldState: Record<string, FieldState> = {};
  for (const f of model.fields) {
    const on = enabled.get(f.somPath) !== false;
    fieldState[f.somPath] = { enabled: on, required: on && (f.required || requiredBy.has(f.somPath)) };
  }
  return { values, issues, skipped, fieldState };
}

const IMPLEMENTED = new Set(["required", "picture", "pattern", "enabledIf", "requiredIf", "dateCompare", "splitDate"]);

function test(c: Cond, read: (path: string) => string): boolean {
  switch (c.op) {
    case "empty": return read(c.field) === "";
    case "notEmpty": return read(c.field) !== "";
    case "equals": return read(c.field) === c.value;
    case "notEquals": return read(c.field) !== c.value;
    case "in": return c.values.includes(read(c.field));
    case "all": return c.of.every((x) => test(x, read));
    case "any": return c.of.some((x) => test(x, read));
    case "not": return !test(c.cond, read);
    default: throw new EngineError("unknown-rule", `unknown condition ${(c as { op: string }).op}`);
  }
}

function editPicture(model: InteractionModel, somPath: string): PictureClause | undefined {
  for (const r of model.rules) {
    if (r.somPath === somPath && r.status === "supported" && r.implementation?.kind === "picture" && r.implementation.role === "edit") {
      return r.implementation.clause;
    }
  }
  return undefined;
}

/** ISO date for a field value, via the field's edit picture when it has one, else `format`. */
function normaliseDate(model: InteractionModel, somPath: string, value: string, format: string): string | null {
  if (value === "") return null;
  const edit = editPicture(model, somPath);
  const iso = edit ? matchPicture(edit, value) : value;
  return iso === null ? null : matchPicture({ kind: "date", pattern: format }, iso) === null ? null : iso;
}

function compare(a: string, op: "<" | "<=" | ">" | ">=", b: string): boolean {
  switch (op) {
    case "<": return a < b;
    case "<=": return a <= b;
    case ">": return a > b;
    case ">=": return a >= b;
  }
}

function localIsoDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
