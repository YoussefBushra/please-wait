// Pure review view-model (design §6.3, R7). No DOM.
import type { Evaluation, Issue, ValueMap } from "../../../core/rule-engine.ts";
import type { Field, InteractionModel, Rule } from "../../../core/schema.ts";
import { buildSteps } from "./steps.ts";

export interface Answer {
  somPath: string;
  stepId: string;
  caption: string;
  /** Option label for lists, the raw text otherwise. */
  display: string;
}

export interface SkippedRow {
  rule: Rule;
  caption: string;
  fieldFilled: boolean;
}

export interface Review {
  answers: Answer[];
  errors: Issue[];
  warnings: Issue[];
  /** Skipped checks on fields the applicant filled in come first. */
  skippedFilled: SkippedRow[];
  skippedOther: SkippedRow[];
  canDownload: boolean;
}

export function buildReview(
  model: InteractionModel,
  _values: ValueMap,
  evaluation: Evaluation,
  acknowledged: boolean,
): Review {
  const answers: Answer[] = [];
  for (const step of buildSteps(model)) {
    for (const f of step.fields) {
      // The engine's values: answers in fields switched off by the form's rules are dropped.
      const v = evaluation.values[f.somPath] ?? "";
      if (f.role === "input" && v.trim() !== "") {
        answers.push({ somPath: f.somPath, stepId: step.id, caption: f.caption, display: displayValue(f, v) });
      }
    }
  }
  const caption = new Map(model.fields.map((f) => [f.somPath, f.caption]));
  const rows = evaluation.skipped.map((s) => ({
    rule: s.rule,
    caption: caption.get(s.rule.somPath) ?? s.rule.somPath,
    fieldFilled: s.fieldFilled,
  }));
  const errors = evaluation.issues.filter((i) => i.severity === "error");
  return {
    answers,
    errors,
    warnings: evaluation.issues.filter((i) => i.severity === "warning"),
    skippedFilled: rows.filter((r) => r.fieldFilled),
    skippedOther: rows.filter((r) => !r.fieldFilled),
    canDownload: errors.length === 0 && acknowledged,
  };
}

function displayValue(f: Field, v: string): string {
  return f.options?.find((o) => o.value === v)?.label ?? v;
}
