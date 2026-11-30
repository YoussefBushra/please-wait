// Dependency graph (design §4.7): which fields must be re-checked when a field changes.
// Built only from translated rule data; nothing is inferred from names or untranslated scripts.
import type { Cond, InteractionModel, Rule, RuleImpl } from "../../../../core/schema.ts";

function condFields(c: Cond, out: Set<string>): void {
  if ("of" in c) c.of.forEach((x) => condFields(x, out));
  else if ("cond" in c) condFields(c.cond, out);
  else out.add(c.field);
}

/** Fields a rule reads, and fields it affects (owner and targets). */
export function ruleFields(r: Rule): { reads: Set<string>; affects: Set<string> } {
  const reads = new Set<string>([r.somPath]);
  const affects = new Set<string>([r.somPath]);
  const impl: RuleImpl | null = r.implementation;
  if (!impl) return { reads, affects };
  if ("when" in impl) condFields(impl.when, reads);
  if ("targets" in impl) impl.targets.forEach((t) => affects.add(t));
  if (impl.kind === "clearIf") affects.add(impl.target);
  if (impl.kind === "splitDate") { reads.add(impl.source.field); [impl.year, impl.month, impl.day].forEach((t) => affects.add(t)); }
  if (impl.kind === "dateCompare") { reads.add(impl.left.field); if ("field" in impl.right) reads.add(impl.right.field); }
  if (impl.kind === "range") for (const o of [impl.min, impl.max]) if (o && "field" in o) reads.add(o.field);
  if (impl.kind === "dayOfMonth") { reads.add(impl.year.field); reads.add(impl.month.field); }
  if (impl.kind === "datePartsCompare") [impl.year, impl.month, impl.day].forEach((x) => reads.add(x.field));
  if (impl.kind === "notEqualFields") impl.fields.forEach((f) => reads.add(f));
  return { reads, affects };
}

/** `dependencies[f]` = sorted fields whose state or issues may change when `f` changes.
 *  Only rules with an implementation contribute; a field does not list itself. */
export function buildDependencies(model: Pick<InteractionModel, "rules">): Record<string, string[]> {
  const deps = new Map<string, Set<string>>();
  for (const r of model.rules) {
    if (!r.implementation) continue;
    const { reads, affects } = ruleFields(r);
    for (const a of reads) {
      for (const b of affects) {
        if (a === b) continue;
        if (!deps.has(a)) deps.set(a, new Set());
        deps.get(a)!.add(b);
      }
    }
  }
  return Object.fromEntries([...deps.keys()].sort().map((k) => [k, [...deps.get(k)!].sort()]));
}
