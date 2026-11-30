// Steps come from model.sections, in model order (necropolis-kit K2.2).
// Grouping and titles are presentation data applied at map time, never a table in core.
import type { Field, InteractionModel } from "../schema.ts";

export interface Step {
  id: string;
  title: string;
  fields: Field[];
}

export function buildSteps(model: InteractionModel): Step[] {
  const byPath = new Map(model.fields.map((f) => [f.somPath, f]));
  const seen = new Set<string>();
  const steps: Step[] = [];
  for (const s of model.sections) {
    const fields = s.fields.map((p) => byPath.get(p)).filter((f): f is Field => f !== undefined && !seen.has(f.somPath));
    for (const f of fields) seen.add(f.somPath);
    if (fields.length) steps.push({ id: s.id, title: s.title, fields });
  }
  // Fail closed on a model whose sections miss fields: show them rather than drop them.
  const rest = model.fields.filter((f) => !seen.has(f.somPath));
  if (rest.length) steps.push({ id: "other", title: "Other fields", fields: rest });
  return steps;
}
