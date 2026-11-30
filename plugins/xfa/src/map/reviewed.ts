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
