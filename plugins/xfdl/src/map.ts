// map verb of the XFDL plugin (necropolis-kit design §4). Deterministic: XFDL's `format` option
// is declarative, so most checks translate directly; computes and anything else are unsupported.
// Browser-compatible.
import { assignSteps, type MapOptions } from "../../../core/plugin.ts";
import { sha256Hex } from "../../../core/provenance.ts";
import {
  SCHEMA_VERSION, type Field, type InteractionModel, type Option, type Provenance, type Rule, type RuleImpl, type RuleType,
} from "../../../core/schema.ts";
import { hasCompute, readXfdl, type XfdlForm, type XfdlItem } from "./reader.ts";

/** Formatting the plugin applies on write (Note §6.14.5); any other flag is unsupported. */
export const APPLIED_FLAGS = ["upper_case", "lower_case", "title_case", "add_ds", "comma_delimit", "space_delimit"];
const CHECK_FLAGS = ["mandatory", "optional", "case_insensitive"];
const NUMERIC = ["integer", "float", "dollar"];
const TYPE_PATTERN: Record<string, string> = {
  integer: "^[+-]?\\d+$",
  float: "^[+-]?(?:\\d+\\.?\\d*|\\.\\d+)$",
  dollar: "^[+-]?(?:\\d+(?:\\.\\d{1,2})?|\\.\\d{1,2})$",
};
const INPUT_TYPES = new Set(["field", "popup", "list", "combobox", "check"]);

/** Field id for a radio group (radios become one field). */
export const groupPath = (page: string, group: string) => `${page}.group:${group}`;

export async function mapXfdl(original: Uint8Array, opts: MapOptions): Promise<InteractionModel> {
  const form = readXfdl(original);
  const inScope = (p: string) => opts.scope.length === 0 || opts.scope.some((s) => p === s || p.startsWith(s + "."));
  const fields: Field[] = [];
  const rules: Rule[] = [];
  const src = (n: { start: number; end: number }) => form.text.slice(n.start, n.end);

  for (const page of form.pages) {
    const cells = page.items.filter((i) => i.type === "cell");
    const radioGroups = new Map<string, XfdlItem[]>();
    for (const it of page.items) {
      const path = `${page.sid}.${it.sid}`;
      if (!inScope(path)) continue;
      if (it.type === "radio") {
        if (!it.group) throw new Error(`radio ${path} has no group`);
        radioGroups.set(it.group, [...(radioGroups.get(it.group) ?? []), it]);
        continue;
      }
      const isSignature = it.type === "button" && it.node.children.some((c) => c.name === "type" && c.text.trim() === "signature");
      if (!INPUT_TYPES.has(it.type) && !isSignature) continue;
      const derived = it.readonly || it.valueComputed || isSignature;
      const field: Field = {
        somPath: path,
        dataPath: path,
        uiType: isSignature ? "signature" : it.type === "check" ? "checkButton" : it.type === "field" ? "textEdit" : "choiceList",
        caption: it.label,
        required: it.format?.flags.includes("mandatory") ?? false,
        maxChars: it.format?.length?.[1] && /^\d+$/.test(it.format.length[1]) ? Number(it.format.length[1]) : null,
        role: derived ? "derived" : "input",
        section: page.sid,
        sourceSha256: await sha256Hex(src(it.node)),
      };
      if (it.type === "check") field.options = [{ value: "on", label: "Yes" }, { value: "off", label: "No" }];
      if (["popup", "list", "combobox"].includes(it.type)) {
        const opts: Option[] = cells.filter((c) => c.group && c.group === it.group).map((c) => ({ value: c.sid, label: c.value.trim() }));
        if (opts.length) field.options = opts;
      }
      fields.push(field);
      rules.push(...(await itemRules(form, it, path, isSignature)));
    }
    for (const [group, radios] of radioGroups) {
      const path = groupPath(page.sid, group);
      const text = radios.map((r) => src(r.node)).join("\n");
      fields.push({
        somPath: path, dataPath: path, uiType: "exclGroup",
        caption: group, required: false, maxChars: null, role: "input", section: page.sid,
        options: radios.map((r) => ({ value: r.sid, label: r.label || r.sid })),
        sourceSha256: await sha256Hex(text),
      });
      for (const r of radios) if (hasCompute(r.node)) rules.push(await unsupported(path, `radio:${r.sid}`, "script", src(r.node), "radio button with a compute"));
    }
  }

  const steps = opts.steps ?? form.pages.map((p) => ({ id: p.sid, title: pageTitle(form, p.sid) || p.sid, prefixes: [p.sid + "."] }));
  return {
    form: {
      formName: opts.formName, version: opts.version,
      sha256: await sha256Hex(original), inspectedAt: opts.now, mappedAt: opts.now,
      templateSha256: await sha256Hex(form.text),
      scope: opts.scope.length ? opts.scope : form.pages.map((p) => p.sid),
      schemaVersion: SCHEMA_VERSION,
    },
    fields,
    rules,
    inert: [],
    dependencies: {},
    sections: assignSteps(fields.map((f) => f.somPath), steps, (p) => p.split(".")[0]),
    overrides: [],
    containers: [],
  };
}

function pageTitle(form: XfdlForm, page: string): string {
  const p = form.root.children.find((c) => c.name === "XFDL")?.children.find((c) => c.name === "page" && c.attrs.sid === page);
  const label = p?.children.find((c) => c.name === "label" && c.attrs.sid === undefined);
  return label ? label.text.trim() : "";
}

function prov(path: string, event: string, kind: Provenance["sourceKind"], hash: string, excerpt: string): Provenance {
  return { sourceSomPath: path, sourceEvent: event, sourceKind: kind, scriptHash: hash, excerpt: excerpt.length > 400 ? excerpt.slice(0, 399) + "…" : excerpt, translationMethod: "deterministic" };
}

async function unsupported(path: string, event: string, kind: Provenance["sourceKind"], text: string, reason: string, ruleType: RuleType = "cross-field"): Promise<Rule> {
  const hash = await sha256Hex(text);
  return { id: `${path}|${event}`, somPath: path, eventOrElement: event, scriptHash: hash, status: "unsupported", ruleType, severity: "error", implementation: null, reason, provenance: prov(path, event, kind, hash, text) };
}

async function itemRules(form: XfdlForm, it: XfdlItem, path: string, isSignature: boolean): Promise<Rule[]> {
  const out: Rule[] = [];
  const text = form.text.slice(it.node.start, it.node.end);
  if (isSignature) {
    out.push(await unsupported(path, "signature", "attribute", text, "signature: signing happens in the original viewer"));
    return out;
  }
  if (it.valueComputed) out.push(await unsupported(path, "compute", "script", text, "computed value (XFDL compute) is not evaluated by the app", "calculate"));
  const f = it.format;
  if (!f) return out;
  const ftext = form.text.slice(f.node.start, f.node.end);
  const hash = await sha256Hex(ftext);
  const ok = (event: string, ruleType: RuleType, impl: RuleImpl, message?: string): Rule => ({
    id: `${path}|format:${event}`, somPath: path, eventOrElement: `format:${event}`, scriptHash: hash,
    status: "supported", ruleType, severity: "error", implementation: impl,
    ...(message ? { message } : {}),
    provenance: prov(path, `format:${event}`, "attribute", hash, ftext),
  });
  const no = async (event: string, reason: string) => ({ ...(await unsupported(path, `format:${event}`, "attribute", ftext, reason, "format")), scriptHash: hash, provenance: prov(path, `format:${event}`, "attribute", hash, ftext) });

  if (f.dataType === "void") return out; // Note §6.14.4: void disables the whole format option
  const msg = f.message;
  const flagsChangeValue = f.flags.some((x) => APPLIED_FLAGS.includes(x)) || f.dataType === "dollar";
  const ci = f.flags.includes("case_insensitive");

  if (f.flags.includes("mandatory")) out.push(ok("mandatory", "required", { kind: "required", emptyValues: [""] }, msg));
  if (f.computedFlags) out.push(await no("compute", "format flag computed at run time (e.g. mandatory/optional by compute) is not evaluated"));
  for (const flag of f.flags) {
    if (CHECK_FLAGS.includes(flag) || APPLIED_FLAGS.includes(flag)) continue;
    out.push(await no(`flag:${flag}`, `format flag "${flag}" is not implemented`));
  }
  for (const u of f.unknown) out.push(await no(`option:${u}`, `format suboption <${u}> is not implemented`));

  if (TYPE_PATTERN[f.dataType]) {
    out.push(ok(`type:${f.dataType}`, "format", { kind: "pattern", source: TYPE_PATTERN[f.dataType], flags: "", normalize: "trim", allowEmpty: true, name: `xfdl#${f.dataType}` }, msg ?? `Enter a valid ${f.dataType === "dollar" ? "amount" : "number"}`));
  } else if (f.dataType && f.dataType !== "string") {
    out.push(await no(`type:${f.dataType}`, `data type "${f.dataType}": parsing and formatting are not implemented, the value is written as typed`));
  }

  const afterFormat = async (event: string) => no(event, "this check applies to the formatted value (XFDL formats before checking), which the app does not reproduce");
  if (f.length) {
    const [min, max] = f.length;
    if (flagsChangeValue) out.push(await afterFormat("length"));
    else if (/^\d+$/.test(min ?? "") && /^\d+$/.test(max ?? "") && Number(min) <= Number(max)) {
      out.push(ok("length", "format", { kind: "pattern", source: `^[\\s\\S]{${min},${max}}$`, flags: "", normalize: "trim", allowEmpty: true, name: "xfdl#length" }, msg ?? `Use ${min} to ${max} characters`));
    } else out.push(await no("length", "length bounds are not two whole numbers"));
  }
  if (f.range) {
    const [lo, hi] = f.range;
    if (flagsChangeValue) out.push(await afterFormat("range"));
    else if (f.dataType === "integer" && /^\d+$/.test(lo ?? "") && /^\d+$/.test(hi ?? "")) {
      out.push(ok("range", "range", { kind: "range", min: { literal: lo }, max: { literal: hi }, numeric: true }, msg ?? `Enter a number from ${lo} to ${hi}`));
    } else out.push(await no("range", `range on "${f.dataType || "string"}" values is not implemented`));
  }
  if (f.template?.length) {
    if (flagsChangeValue) out.push(await afterFormat("template"));
    else {
      const source = `^(?:${f.template.map(templateRegex).join("|")})$`;
      out.push(ok("template", "format", { kind: "pattern", source, flags: ci ? "i" : "", normalize: "trim", allowEmpty: true, name: "xfdl#template" }, msg ?? `Use the form ${f.template.join(" or ")}`));
    }
  }
  return out;
}

/** XFDL template wildcards (Note §6.14.6) → regex. Other characters are literal. */
export function templateRegex(t: string): string {
  let out = "";
  for (const ch of t) {
    switch (ch) {
      case "?": out += "."; break;
      case "*": out += "[\\s\\S]*"; break;
      case "#": out += "\\d"; break;
      case "%": out += "\\d*"; break;
      case "@": out += "[A-Za-z]"; break;
      case "!": out += "[A-Za-z]*"; break;
      default: out += ch.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");
    }
  }
  return out;
}

// Scaffold signature kept for the generated CLI and test.
export async function map(original: Uint8Array): Promise<InteractionModel> {
  return mapXfdl(original, { scope: [], formName: "XFDL form", version: "unknown", now: new Date(0).toISOString() });
}
