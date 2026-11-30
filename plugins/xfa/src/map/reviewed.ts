// Binds reviewed, agent-assisted translations (design §4.5) to the current template.
// The file is data written at developer time; nothing here generates or runs translations.
// Binding is by exact hash: any change to the cited source turns the rules into needs-review.
// Browser-compatible, no node: imports.
import type { Element } from "@xmldom/xmldom";
import { sha256Hex } from "../../../../core/provenance.ts";
import type { Rule, RuleImpl, RuleType, Severity } from "../../../../core/schema.ts";
import { childElements } from "../datasets.ts";
import { cutFunction } from "./js-tokens.ts";
import { excerptOf } from "./sources.ts";

export interface ReviewedRule {
  id: string;
  owner: string;
  ruleType: RuleType;
  severity: Severity;
  message?: string;
  impl: RuleImpl;
}

export interface ReviewedCase {
  values: Record<string, string>;
  expect: {
    enabled?: Record<string, boolean>;
    cleared?: string[];
    issues?: string[];
    noIssues?: string[];
    derived?: Record<string, string>;
  };
}

export interface ReviewedEntry {
  fn: string;
  fnHash: string;
  citation: string;
  translationNote?: string;
  extraSources?: { somPath: string; event: string; scriptHash: string; citation: string }[];
  /** Other script-object functions the translation depends on (callers and wrappers). */
  alsoFunctions?: { script: string; fn: string; fnHash: string; citation: string }[];
  rules: ReviewedRule[];
  ignored: string[];
  cases: ReviewedCase[];
}

export interface ReviewedFile {
  /** Calendar date (YYYY-MM-DD) the test cases are written for; "today" in date rules means this
   *  day when the cases run, so the cases do not change meaning as time passes. */
  casesAsOf?: string;
  source: { somPath: string; event: string; script: string; scriptHash: string };
  translatedBy: string;
  method: "agent-assisted" | "manual";
  reviewed: { by: string; at: string } | null;
  entries: ReviewedEntry[];
}

/** Text of the script under `<event activity=…>` of the node at `somPath` (event "event:<activity>"). */
export function findOwnerScript(root: Element, somPath: string, event: string): string {
  let node: Element = root;
  for (const part of somPath.split(".")) {
    const next = childElements(node).find((c) => c.getAttribute("name") === part)
      ?? deepFind(node, part);
    if (!next) throw new Error(`reviewed: ${somPath} not found in template`);
    node = next;
  }
  const activity = event.replace(/^event:/, "");
  const ev = childElements(node).find((c) => c.localName === "event" && c.getAttribute("activity") === activity);
  const script = ev && childElements(ev).find((c) => c.localName === "script");
  if (!script) throw new Error(`reviewed: no ${event} script at ${somPath}`);
  return script.textContent ?? "";
}

/** Unnamed containers (e.g. <area>, unnamed subforms) are transparent in SOM paths. */
function deepFind(node: Element, name: string): Element | undefined {
  for (const c of childElements(node)) {
    if (c.getAttribute("name") === name) return c;
    if (!c.getAttribute("name") && ["subform", "area"].includes(c.localName ?? "")) {
      const hit = deepFind(c, name);
      if (hit) return hit;
    }
  }
  return undefined;
}

function scriptObject(root: Element, name: string): string | null {
  const s = Array.from(root.getElementsByTagName("script")).find((x) => x.getAttribute("name") === name);
  return s ? (s.textContent ?? "") : null;
}

/** Rules for one reviewed file, bound to the given template. `file` is the repo path, for provenance. */
export async function bindReviewed(root: Element, data: ReviewedFile, file: string): Promise<Rule[]> {
  const object = scriptObject(root, data.source.script);
  const objectOk = object !== null && (await sha256Hex(object)) === data.source.scriptHash;
  const out: Rule[] = [];
  for (const entry of data.entries) {
    let fnOk = false;
    if (object !== null) {
      try {
        const fn = cutFunction(object, entry.fn);
        fnOk = (await sha256Hex(fn)) === entry.fnHash && fn.includes(entry.citation);
      } catch {
        fnOk = false;
      }
    }
    let extraOk = true;
    for (const x of entry.extraSources ?? []) {
      try {
        const t = findOwnerScript(root, x.somPath, x.event);
        if ((await sha256Hex(t)) !== x.scriptHash || !t.includes(x.citation)) extraOk = false;
      } catch {
        extraOk = false;
      }
    }
    for (const x of entry.alsoFunctions ?? []) {
      const src = scriptObject(root, x.script);
      try {
        const fn = src === null ? "" : cutFunction(src, x.fn);
        if (!fn || (await sha256Hex(fn)) !== x.fnHash || !fn.includes(x.citation)) extraOk = false;
      } catch {
        extraOk = false;
      }
    }
    const current = objectOk && fnOk && extraOk;
    const reason = !current
      ? "source changed since translation"
      : data.reviewed === null ? "translation not yet reviewed by a person" : undefined;
    for (const r of entry.rules) {
      out.push({
        id: `${data.source.script}#${entry.fn}/${r.id}`,
        somPath: r.owner,
        eventOrElement: `${data.source.event}:${data.source.script}#${entry.fn}`,
        scriptHash: entry.fnHash,
        status: reason ? "needs-review" : "supported",
        ruleType: r.ruleType,
        severity: r.severity,
        implementation: r.impl,
        ...(reason ? { reason } : {}),
        ...(r.message ? { message: r.message } : {}),
        provenance: {
          sourceSomPath: data.source.somPath,
          sourceEvent: `${data.source.event}:${data.source.script}`,
          sourceKind: "script",
          scriptHash: entry.fnHash,
          excerpt: excerptOf(entry.citation),
          language: "javascript",
          library: [
            { object: data.source.script, fn: entry.fn, fnHash: entry.fnHash },
            ...(entry.alsoFunctions ?? []).map((x) => ({ object: x.script, fn: x.fn, fnHash: x.fnHash })),
          ],
          translationMethod: data.method,
          translatedBy: data.translatedBy,
          ...(data.reviewed ? { reviewed: { ...data.reviewed, file } } : {}),
        },
      });
    }
  }
  return out;
}

/** Everything `propose_rule` (MCP) requires of a reviewed file before writing it, as a list of
 *  problems (empty = valid). `base` supplies the fields; the file's rules are run in its engine.
 *  The engine and schema validator are passed in to keep this module free of app imports. */
export async function checkReviewed(
  root: Element,
  data: ReviewedFile,
  file: string,
  base: { fields: { somPath: string }[] },
  run: {
    validate(rules: Rule[]): void;
    evaluate(rules: Rule[], values: Record<string, string>, now: Date): {
      issues: { ruleId: string }[]; fieldState: Record<string, { enabled: boolean }>; values: Record<string, string>;
    };
  },
): Promise<string[]> {
  const errors: string[] = [];
  if (!/^plugins\/xfa\/reviewed\/[\w.-]+\/[\w.-]+\.json$/.test(file)) errors.push(`file must be plugins/xfa/reviewed/<form>/<name>.json, got ${file}`);
  if (data.reviewed !== null) errors.push("reviewed must be null: only a person signs off, by editing the file");
  if (!/\S/.test(data.translatedBy ?? "")) errors.push("translatedBy is required");
  const object = scriptObject(root, data.source?.script ?? "");
  if (object === null) errors.push(`script object ${data.source?.script} not found`);
  else if ((await sha256Hex(object)) !== data.source.scriptHash) errors.push("source.scriptHash does not match the template");
  if (!Array.isArray(data.entries) || data.entries.length === 0) errors.push("entries is empty");
  const fieldSet = new Set(base.fields.map((f) => f.somPath));
  for (const [k, e] of (data.entries ?? []).entries()) {
    const at = `entries[${k}] ${e.fn}`;
    if (object !== null) {
      try {
        const fn = cutFunction(object, e.fn);
        if ((await sha256Hex(fn)) !== e.fnHash) errors.push(`${at}: fnHash does not match`);
        if (!fn.includes(e.citation)) errors.push(`${at}: citation is not verbatim in the function`);
      } catch (err) {
        errors.push(`${at}: ${(err as Error).message}`);
      }
    }
    for (const x of e.alsoFunctions ?? []) {
      const src = scriptObject(root, x.script);
      try {
        const t = src === null ? "" : cutFunction(src, x.fn);
        if (!t || (await sha256Hex(t)) !== x.fnHash) errors.push(`${at}: alsoFunctions ${x.script}.${x.fn} hash does not match`);
        else if (!t.includes(x.citation)) errors.push(`${at}: alsoFunctions ${x.script}.${x.fn} citation not verbatim`);
      } catch (err) {
        errors.push(`${at}: alsoFunctions ${x.script}.${x.fn}: ${(err as Error).message}`);
      }
    }
    for (const x of e.extraSources ?? []) {
      try {
        const t = findOwnerScript(root, x.somPath, x.event);
        if ((await sha256Hex(t)) !== x.scriptHash) errors.push(`${at}: extraSources ${x.somPath} hash does not match`);
        else if (!t.includes(x.citation)) errors.push(`${at}: extraSources ${x.somPath} citation not verbatim`);
      } catch (err) {
        errors.push(`${at}: ${(err as Error).message}`);
      }
    }
    if (!Array.isArray(e.ignored) || e.ignored.length === 0) errors.push(`${at}: ignored must list what is not translated`);
    for (const r of e.rules ?? []) if (!fieldSet.has(r.owner)) errors.push(`${at}: rule ${r.id} owner ${r.owner} is not a field in scope`);
    const cases = e.cases ?? [];
    if (cases.length < 2) errors.push(`${at}: needs at least two cases`);
    const neg = cases.some((c) => (c.expect.issues ?? []).length > 0 || Object.values(c.expect.enabled ?? {}).includes(false));
    const pos = cases.some((c) => (c.expect.noIssues ?? []).length > 0 || Object.values(c.expect.enabled ?? {}).includes(true));
    if (!neg || !pos) errors.push(`${at}: needs a positive and a negative case`);
  }
  if (errors.length) return errors;

  // Structural checks passed: bind, validate implementations, run every case.
  const rules = (await bindReviewed(root, data, file)).map((r) => ({ ...r, status: "supported" as const, reason: undefined }));
  try {
    run.validate(rules);
  } catch (err) {
    return [`implementation rejected: ${(err as Error).message}`];
  }
  for (const [k, e] of data.entries.entries()) {
    const id = (local: string) => `${data.source.script}#${e.fn}/${local}`;
    const mine = rules.filter((r) => e.rules.some((x) => id(x.id) === r.id));
    for (const [n, c] of e.cases.entries()) {
      let ev;
      try {
        ev = run.evaluate(mine, c.values, casesDate(data));
      } catch (err) {
        errors.push(`entries[${k}] case ${n}: engine error: ${(err as Error).message}`);
        continue;
      }
      const ids = new Set(ev.issues.map((i) => i.ruleId));
      for (const i of c.expect.issues ?? []) if (!ids.has(id(i))) errors.push(`entries[${k}] case ${n}: expected issue ${i}`);
      for (const i of c.expect.noIssues ?? []) if (ids.has(id(i))) errors.push(`entries[${k}] case ${n}: unexpected issue ${i}`);
      for (const [f, on] of Object.entries(c.expect.enabled ?? {})) if (ev.fieldState[f]?.enabled !== on) errors.push(`entries[${k}] case ${n}: ${f} enabled should be ${on}`);
      for (const f of c.expect.cleared ?? []) if (ev.values[f] !== undefined) errors.push(`entries[${k}] case ${n}: ${f} should be cleared`);
      for (const [f, v] of Object.entries(c.expect.derived ?? {})) if (ev.values[f] !== v) errors.push(`entries[${k}] case ${n}: ${f} should be ${v}`);
    }
  }
  return errors;
}

/** The date test cases are evaluated at: `casesAsOf` at local noon, else now. */
export function casesDate(data: Pick<ReviewedFile, "casesAsOf">): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(data.casesAsOf ?? "");
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12) : new Date();
}
