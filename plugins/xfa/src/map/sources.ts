// Source inventory and fallback translator. Design §4.3 and §4.6.
//
// Every script, picture, nullTest attribute and unresolved bindItems under the scope becomes
// exactly one Rule or one InertSource. Only nullTest is translated here; everything else with
// content is an `unsupported` rule, so it is shown to the applicant and never silently passes.
// Browser-compatible, no node: imports.
import type { Element } from "@xmldom/xmldom";
import { compilePicture } from "../../../../core/picture.ts";
import { sha256Hex } from "../../../../core/provenance.ts";
import type {
  Field, InertSource, InertWhy, Rule, RuleType, Severity, SourceKind,
} from "../../../../core/schema.ts";
import { childElements, parseXml } from "../datasets.ts";
import { extractFields } from "./fields.ts";
import { classifyScript } from "./js-tokens.ts";
import { collectScope } from "./scope.ts";

export interface Source {
  /** `${somPath}|${eventOrElement}`; unique across the inventory. */
  key: string;
  somPath: string;
  eventOrElement: string;
  kind: SourceKind;
  /** The text that is hashed (design §3.1). */
  text: string;
  language?: "javascript" | "formcalc";
  severity: Severity;
  message?: string;
  /** Why the source is untranslatable, when the mapper already knows. */
  reason?: string;
}

export interface MapSourcesResult {
  sources: Source[];
  rules: Rule[];
  inert: InertSource[];
  /** Owners that carry sources but are not in the field table (subforms, draws, Yes/No children). */
  containers: string[];
}

const OWNER_KINDS = ["subform", "area", "field", "exclGroup", "draw"];
const NO_TRANSLATOR = "no translator yet";

export async function mapSources(templateXml: string, scope: string[]): Promise<MapSourcesResult> {
  const root = parseXml(templateXml).documentElement!;
  const fields = await extractFields(templateXml, scope);
  const unresolved = new Set(fields.filter((f) => f.options === undefined).map((f) => f.somPath));
  const lovText = Array.from(root.getElementsByTagName("script")).find((s) => s.getAttribute("name") === "LOV")?.textContent ?? "";
  const lovHash = await sha256Hex(lovText);

  const sources: Source[] = [];
  const keys = new Set<string>();
  const add = (s: Omit<Source, "key">) => {
    let eventOrElement = s.eventOrElement;
    for (let n = 2; keys.has(`${s.somPath}|${eventOrElement}`); n++) eventOrElement = `${s.eventOrElement}#${n}`;
    const key = `${s.somPath}|${eventOrElement}`;
    keys.add(key);
    sources.push({ ...s, eventOrElement, key });
  };

  for (const node of collectScope(root, scope)) {
    for (const s of ownerSources(node.el, node.somPath)) add(s);
    if (node.kind === "field" && unresolved.has(node.somPath)) {
      const bind = childElements(node.el).filter((c) => c.localName === "bindItems");
      for (const b of bind) {
        const text = `${b.getAttribute("ref")}|${b.getAttribute("labelRef")}|${b.getAttribute("valueRef")}\n${lovHash}`;
        const reason = /^xfa\.datasets\.LOVFile\.LOV\./.test(b.getAttribute("ref") ?? "")
          ? "list has bindItems and non-blank static items"
          : "dynamic list source";
        add({ somPath: node.somPath, eventOrElement: "bindItems", kind: "bindItems", text, severity: "error", reason });
      }
    }
  }

  const rules: Rule[] = [];
  const inert: InertSource[] = [];
  for (const s of sources) {
    const hash = await sha256Hex(s.text);
    const dead = deadWhy(s);
    if (dead) {
      inert.push({
        somPath: s.somPath, eventOrElement: s.eventOrElement, scriptHash: hash, why: dead.why,
        ...(dead.detail ? { detail: dead.detail } : {}),
      });
    } else {
      rules.push(exclusiveClick(s, hash, fields) ?? translate(s, hash));
    }
  }
  assertCoverage(sources, rules, inert);
  const fieldPaths = new Set(fields.map((f) => f.somPath));
  const containers = [...new Set(sources.map((s) => s.somPath))].filter((p) => !fieldPaths.has(p));
  return { sources, rules, inert, containers };
}

/** Every source belonging to one owner element (not to nested owners). */
function ownerSources(owner: Element, somPath: string): Omit<Source, "key">[] {
  const out: Omit<Source, "key">[] = [];
  const validate = childElements(owner).find((c) => c.localName === "validate");
  const nullTest = validate?.getAttribute("nullTest");
  if (validate && (nullTest === "error" || nullTest === "warning")) {
    const msg = childElements(validate).find((c) => c.localName === "message");
    const text = msg && childElements(msg).find((c) => c.localName === "text" && c.getAttribute("name") === "nullTest");
    out.push({
      somPath,
      eventOrElement: "validate@nullTest",
      kind: "attribute",
      text: `validate@nullTest=${nullTest}`,
      severity: nullTest,
      ...(text?.textContent?.trim() ? { message: text.textContent.replace(/\s+/g, " ").trim() } : {}),
    });
  }
  const scriptTest = validate?.getAttribute("scriptTest");
  const formatTest = validate?.getAttribute("formatTest");
  const validateSeverity: Severity = scriptTest === "warning" ? "warning" : "error";

  const visit = (el: Element) => {
    for (const c of childElements(el)) {
      const name = c.localName ?? "";
      if (OWNER_KINDS.includes(name)) continue; // belongs to a nested owner
      const parent = el.localName ?? "";
      if (name === "script") {
        const language = languageOf(c);
        const blocked = language.language === "javascript" ? classifyScript(c.textContent ?? "")
          : language.language === "formcalc" ? classifyFormCalc(c.textContent ?? "") : null;
        out.push({
          somPath,
          eventOrElement: scriptLabel(el),
          kind: "script",
          text: c.textContent ?? "",
          ...language,
          ...(blocked?.kind === "unsupported" ? { reason: blocked.reason } : {}),
          severity: parent === "validate" ? validateSeverity : "error",
        });
      } else if (name === "picture") {
        const ft = el.localName === "validate" ? formatTestMessage(el) : undefined;
        out.push({
          ...(ft ? { message: ft } : {}),
          somPath,
          eventOrElement: pictureLabel(el),
          kind: "picture",
          text: c.textContent ?? "",
          // The display-picture check is XFA's formatTest, whose default is "warning".
          severity: formatTest === "error" ? "error" : "warning",
        });
      } else {
        visit(c);
      }
    }
  };
  visit(owner);
  return out;
}

function scriptLabel(parent: Element): string {
  const name = parent.localName ?? "script";
  if (name === "event") return `event:${parent.getAttribute("activity") ?? "unknown"}`;
  if (name === "validate" || name === "calculate") return name;
  const named = parent.getAttribute("name");
  return named ? `${name}:${named}` : `${name}:script`;
}

function pictureLabel(parent: Element): string {
  const name = parent.localName ?? "unknown";
  const grand = (parent.parentNode as unknown as Element | null)?.localName;
  if (name === "ui" || grand === "ui") return "picture:edit";
  if (name === "format") return "picture:display";
  if (name === "bind") return "picture:data";
  if (name === "validate") return "picture:validate";
  return `picture:${name}`;
}

function languageOf(script: Element): { language?: "javascript" | "formcalc" } {
  const type = script.getAttribute("contentType");
  if (type === null) return { language: "formcalc" }; // XFA default for a script with no contentType
  if (/javascript/i.test(type)) return { language: "javascript" };
  if (/formcalc/i.test(type)) return { language: "formcalc" };
  return {};
}

function deadWhy(s: Source): { why: InertWhy; detail?: string } | null {
  if (s.kind !== "script" && s.kind !== "picture") return null;
  if (s.text.trim() === "") return { why: "empty" };
  if (s.kind === "script" && s.language === "javascript") {
    const c = classifyScript(s.text);
    if (c?.kind === "inert") return { why: c.why, ...(c.detail ? { detail: c.detail } : {}) };
  }
  return null;
}

function translate(s: Source, scriptHash: string): Rule {
  const base = {
    id: s.key,
    somPath: s.somPath,
    eventOrElement: s.eventOrElement,
    scriptHash,
    severity: s.severity,
    ...(s.message ? { message: s.message } : {}),
  };
  const provenance = {
    sourceSomPath: s.somPath,
    sourceEvent: s.eventOrElement,
    sourceKind: s.kind,
    scriptHash,
    excerpt: excerptOf(s.text),
    ...(s.language ? { language: s.language } : {}),
    translationMethod: "deterministic" as const,
  };
  if (s.kind === "attribute") {
    return {
      ...base,
      status: "supported",
      ruleType: "required",
      implementation: { kind: "required", emptyValues: [""] },
      provenance,
    };
  }
  if (s.kind === "picture") {
    const role = { "picture:edit": "edit", "picture:display": "display", "picture:data": "data", "picture:validate": "validate" }[s.eventOrElement.replace(/#\d+$/, "")] as
      | "edit" | "display" | "data" | "validate" | undefined;
    const clause = role ? compilePicture(s.text) : null;
    if (role && clause) {
      return {
        ...base,
        status: "supported",
        ruleType: "picture",
        implementation: { kind: "picture", role, clause },
        provenance,
      };
    }
  }
  return {
    ...base,
    status: "unsupported",
    ruleType: placeholderType(s),
    implementation: null,
    reason: s.reason ?? NO_TRANSLATOR,
    provenance,
  };
}

/** Category for an untranslated source; it only groups the entry in the review screen. */
function placeholderType(s: Source): RuleType {
  if (s.kind === "picture") return "picture";
  if (s.eventOrElement === "calculate") return "calculate";
  if (s.eventOrElement === "validate" || s.kind === "bindItems") return "format";
  return "cross-field";
}

/** Every source must come out exactly once as a Rule or an InertSource (design §4.6). */
export function assertCoverage(sources: Source[], rules: Rule[], inert: InertSource[]): void {
  const counts = new Map<string, number>();
  for (const r of rules) counts.set(r.id, (counts.get(r.id) ?? 0) + 1);
  for (const i of inert) {
    const k = `${i.somPath}|${i.eventOrElement}`;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const known = new Set(sources.map((s) => s.key));
  for (const s of sources) {
    const n = counts.get(s.key) ?? 0;
    if (n === 0) throw new Error(`coverage: unaccounted source ${s.key}`);
    if (n > 1) throw new Error(`coverage: source ${s.key} accounted for more than once`);
  }
  for (const k of counts.keys()) {
    if (!known.has(k)) throw new Error(`coverage: output without a source: ${k}`);
  }
}

const SOM_REF = /^[A-Za-z_][\w]*(?:\[\d+\])?(?:\.[A-Za-z_][\w]*(?:\[\d+\])?)*$/;

/** FormCalc is never run by the app. A script that is only a SOM reference copies that node's
 *  value (IMM 5257 page 5 copies its barcode fields this way); say so. Anything else is plain
 *  unsupported. Empty scripts are inert before this is reached. */
export function classifyFormCalc(src: string): { kind: "unsupported"; reason: string } {
  const t = src.trim();
  if (SOM_REF.test(t)) return { kind: "unsupported", reason: `FormCalc calculate copying ${t}; FormCalc is not run by the app (Adobe Reader computes it)` };
  return { kind: "unsupported", reason: "FormCalc script; FormCalc is not run by the app" };
}

export const EXCERPT_MAX = 400;
/** Verbatim excerpt for display; only cut, never rewritten. */
export function excerptOf(text: string): string {
  const t = text.replace(/^\s+/, "");
  return t.length <= EXCERPT_MAX ? t : t.slice(0, EXCERPT_MAX - 1) + "…";
}

/** <validate><message><text name="formatTest">: the form's own wording for a format error. */
function formatTestMessage(validate: Element): string | undefined {
  const msg = childElements(validate).find((c) => c.localName === "message");
  const t = msg && childElements(msg).find((c) => c.localName === "text" && c.getAttribute("name") === "formatTest");
  const text = t?.textContent?.replace(/\s+/g, " ").trim();
  return text || undefined;
}

const EXCLUSIVE_STMT = /^this\.resolveNode\("([A-Za-z_][\w]*)"\)\.rawValue = "0";$/;

/** Deterministic translator (necropolis-kit K8.3): a checkbox click script whose only statements
 *  uncheck sibling checkboxes, `this.resolveNode("Sibling").rawValue = "0";`, means "at most one
 *  of these is checked". Anything else in the script, a sibling that is not a checkbox field, or
 *  an off value other than "0" leaves the script to the other translators. */
function exclusiveClick(s: Source, scriptHash: string, fields: Field[]): Rule | null {
  if (s.kind !== "script" || s.language !== "javascript" || !s.eventOrElement.startsWith("event:click")) return null;
  // Comments removed; any string containing "//" or "/*" simply fails the exact match below.
  const raw = s.text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n\r]*/g, "");
  const stmts = raw.split(/\r?\n|(?<=;)/).map((x) => x.trim()).filter(Boolean);
  if (!stmts.length) return null;
  const self = fields.find((f) => f.somPath === s.somPath);
  if (!self || self.uiType !== "checkButton" || self.options?.length !== 2) return null;
  const parent = s.somPath.slice(0, s.somPath.lastIndexOf("."));
  const siblings: Field[] = [];
  for (const st of stmts) {
    const m = EXCLUSIVE_STMT.exec(st.replace(/\s+/g, " ").replace(/ ;$/, ";"));
    if (!m) return null;
    const sib = fields.find((f) => f.somPath === `${parent}.${m[1]}`);
    if (!sib || sib.uiType !== "checkButton" || sib.options?.[1]?.value !== "0") return null;
    siblings.push(sib);
  }
  const on = (f: Field) => ({ op: "equals" as const, field: f.somPath, value: f.options![0].value });
  return {
    id: s.key, somPath: s.somPath, eventOrElement: s.eventOrElement, scriptHash,
    status: "supported", ruleType: "cross-field", severity: "error",
    message: `Choose only one of: ${[self, ...siblings].map((f) => f.caption || f.somPath.split(".").pop()).join(", ")}`,
    implementation: { kind: "forbidIf", when: { op: "all", of: [on(self), { op: "any", of: siblings.map(on) }] } },
    provenance: { sourceSomPath: s.somPath, sourceEvent: s.eventOrElement, sourceKind: "script", scriptHash, excerpt: excerptOf(s.text), language: "javascript", translationMethod: "deterministic" },
  };
}
