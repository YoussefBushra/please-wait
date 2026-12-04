// The review desk's report: one line per rule taken from the form, grouped by the form's own
// sections, with pass, fail or not run. Pure: the rule engine (core/rule-engine.ts) decides
// pass and fail; this only arranges its result. Browser-safe.
import type { Evaluation } from "../../../core/rule-engine.ts";
import type { InteractionModel, Rule } from "../../../core/schema.ts";

export type Outcome = "pass" | "fail" | "not-run";

export interface ReportLine {
  rule: Rule;
  outcome: Outcome;
  /** For a failure: the field's caption and the engine's message (the form's own wording). */
  explanation: string;
  /** For a failure: the engine's message alone, without the caption. */
  message?: string;
  severity?: "error" | "warning";
  /** Field the line is about (the rule's owner, or the field the failure names). */
  somPath: string;
}

export interface ReportGroup { id: string; title: string; lines: ReportLine[]; failures: number }

export interface Report {
  total: number;
  run: number;
  notRun: number;
  failing: number;
  errors: number;
  warnings: number;
  groups: ReportGroup[];
  /** Field paths with a failing rule, for marking on the rendered form. */
  failedFields: Map<string, ReportLine[]>;
}

const WHOLE_FORM = { id: "whole-form", title: "Whole form (rules on containers)" };

export function buildReport(model: InteractionModel, ev: Evaluation): Report {
  const sectionOf = new Map<string, { id: string; title: string }>();
  for (const s of model.sections) for (const f of s.fields) sectionOf.set(f, { id: s.id, title: s.title });
  const caption = (p: string) => model.fields.find((f) => f.somPath === p)?.caption?.replace(/\s+/g, " ").trim() || p.split(".").pop()!;
  // A container rule belongs to the first section that has a field inside the container.
  const sectionFor = (p: string) => sectionOf.get(p) ?? [...sectionOf.entries()].find(([f]) => f.startsWith(p + "."))?.[1] ?? WHOLE_FORM;

  const groups = new Map<string, ReportGroup>();
  for (const s of [...model.sections, WHOLE_FORM]) groups.set(s.id, { id: s.id, title: s.title, lines: [], failures: 0 });
  const failedFields = new Map<string, ReportLine[]>();
  let errors = 0, warnings = 0, failing = 0;

  for (const rule of model.rules) {
    if (rule.status !== "supported") {
      groups.get(sectionFor(rule.somPath).id)!.lines.push({ rule, outcome: "not-run", explanation: "", somPath: rule.somPath });
      continue;
    }
    const issues = ev.issues.filter((i) => i.ruleId === rule.id);
    if (!issues.length) {
      groups.get(sectionFor(rule.somPath).id)!.lines.push({ rule, outcome: "pass", explanation: "", somPath: rule.somPath });
      continue;
    }
    failing++;
    for (const i of issues) {
      const text = i.message.includes(i.caption) ? i.message : `${caption(i.somPath)}: ${i.message}`;
      const line: ReportLine = { rule, outcome: "fail", explanation: text, message: i.message, severity: i.severity, somPath: i.somPath };
      if (i.severity === "error") errors++; else warnings++;
      groups.get(sectionFor(i.somPath).id)!.lines.push(line);
      failedFields.set(i.somPath, [...(failedFields.get(i.somPath) ?? []), line]);
    }
  }
  const order = { fail: 0, "not-run": 1, pass: 2 };
  for (const g of groups.values()) {
    g.lines.sort((a, b) => order[a.outcome] - order[b.outcome]);
    g.failures = g.lines.filter((l) => l.outcome === "fail").length;
  }
  const run = model.rules.filter((r) => r.status === "supported").length;
  return {
    total: model.rules.length, run, notRun: model.rules.length - run, failing, errors, warnings,
    groups: [...groups.values()].filter((g) => g.lines.length),
    failedFields,
  };
}
