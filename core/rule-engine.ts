// Client-side rule engine, v0: load gate, status gate, `required`, fieldState.
// Pure and deterministic: no I/O, no clock reads, no randomness. Design §5.
// Fail closed: a supported rule the engine cannot run throws instead of passing.
import { matchPicture } from "./picture.ts";
import type { InteractionModel, Rule, Severity } from "./schema.ts";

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

export function evaluate(model: InteractionModel, input: ValueMap, _opts: EngineOptions): Evaluation {
  const fieldByPath = new Map(model.fields.map((f) => [f.somPath, f]));
  const owners = new Set<string>([...fieldByPath.keys(), ...model.containers]);

  // 1. Load gate.
  for (const r of model.rules) {
    if (!owners.has(r.somPath)) throw new EngineError("unknown-rule", `rule ${r.id}: unknown owner ${r.somPath}`);
    if (r.implementation && !KNOWN_KINDS.has(r.implementation.kind)) {
      throw new EngineError("unknown-rule", `rule ${r.id}: unknown kind ${String(r.implementation.kind)}`);
    }
  }

  const overridden = (r: Rule) => model.overrides.some((o) => o.ruleId === r.id && o.scriptHash === r.scriptHash);
  const issues: Issue[] = [];
  const skipped: SkippedRule[] = [];

  for (const r of model.rules) {
    const field = fieldByPath.get(r.somPath);
    // 2. Status gate.
    const runs = r.status === "supported" || (r.status === "needs-review" && overridden(r));
    if (!runs || !r.implementation) {
      skipped.push({ rule: r, fieldFilled: field ? (input[r.somPath] ?? "").trim() !== "" : false });
      continue;
    }
    const impl = r.implementation;
    if (impl.kind === "picture") {
      if (!field) throw new EngineError("unknown-rule", `rule ${r.id}: picture rule needs a field owner`);
      if (impl.role === "display" || field.role === "derived") continue; // display only formats
      const value = (input[r.somPath] ?? "").trim();
      if (value === "") continue; // emptiness is the required rule's business
      // A data picture applies to the value after the edit picture has normalised it.
      const editRule = model.rules.find((x) => x.somPath === r.somPath && x.status === "supported"
        && x.implementation?.kind === "picture" && x.implementation.role === "edit");
      let candidate: string | null = value;
      if (impl.role === "data" && editRule?.implementation?.kind === "picture") {
        candidate = matchPicture(editRule.implementation.clause, value);
      }
      if (candidate === null || matchPicture(impl.clause, candidate) === null) {
        issues.push({
          ruleId: r.id, somPath: r.somPath, caption: field.caption, severity: r.severity, code: "picture",
          message: r.message ?? `${field.caption}: this does not match the format the form expects`,
        });
      }
      continue;
    }
    if (impl.kind !== "required") {
      throw new EngineError("unimplemented-rule", `rule ${r.id}: engine cannot run "${impl.kind}" yet`);
    }
    if (!field) throw new EngineError("unknown-rule", `rule ${r.id}: required rule needs a field owner`);
    // A derived field is set by a script, not by the applicant: nothing to ask them for.
    if (field.role === "derived") {
      skipped.push({ rule: r, fieldFilled: false });
      continue;
    }
    const value = (input[r.somPath] ?? "").trim();
    if (impl.emptyValues.includes(value)) {
      issues.push({
        ruleId: r.id,
        somPath: r.somPath,
        caption: field.caption,
        severity: r.severity,
        code: "required",
        message: r.message ?? `${field.caption} is required`,
      });
    }
  }

  const fieldState: Record<string, FieldState> = {};
  for (const f of model.fields) fieldState[f.somPath] = { enabled: true, required: f.required };

  return { values: { ...input }, issues, skipped, fieldState };
}
