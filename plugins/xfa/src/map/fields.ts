// Field table: walks the template DOM and records every field/exclGroup under the
// requested SOM scope prefixes. Design §4.1. Browser-compatible, no node: imports.
//
// Nothing is inferred from names or captions: caption comes from <caption> or, as a
// labelled fallback, <assist><speak>; unknown widget kinds throw (fail closed).
import { XMLSerializer, type Element } from "@xmldom/xmldom";
import { sha256Hex } from "../../../../core/provenance.ts";
import type { Field, Option, UiType } from "../../../../core/schema.ts";
import { childElements, parseXml } from "../datasets.ts";
import { resolveDataPathIn } from "./binding.ts";
import { choiceOptions, exclGroupOptions, loadLov, type LovTable } from "./options.ts";

const UI_KINDS: Record<string, UiType> = {
  textEdit: "textEdit",
  checkButton: "checkButton",
  choiceList: "choiceList",
  imageEdit: "picture",
  dateTimeEdit: "dateTimeEdit",
  button: "button",
  barcode: "barcode",
  numericEdit: "numericEdit",
  signature: "signature",
};

const SOM_KINDS = ["field", "exclGroup", "subform", "area"];

const NEVER_WRITTEN: UiType[] = ["button", "barcode", "signature"];

/** Fields and exclGroups under the scope prefixes, in template order.
 *  An exclGroup is one entry; its Yes/No child fields are not listed. */
export async function extractFields(templateXml: string, scope: string[]): Promise<Field[]> {
  const root = parseXml(templateXml).documentElement!;
  const serializer = new XMLSerializer();
  const found: { el: Element; chain: string[]; prefix: string; name: string; duplicate: boolean }[] = [];

  const walk = (container: Element, chain: string[]) => {
    const seen = new Map<string, number>();
    const kids = childElements(container);
    for (const el of kids) {
      const n = el.getAttribute("name");
      if (n && SOM_KINDS.includes(el.localName ?? "")) seen.set(n, (seen.get(n) ?? 0) + 1);
    }
    const index = new Map<string, number>();
    for (const el of kids) {
      const base = el.getAttribute("name");
      let name = base;
      const kind = el.localName;
      // Same-named siblings are legal XFA; SOM tells them apart as Name[1], Name[2]...
      let duplicate = false;
      if (base && SOM_KINDS.includes(kind ?? "") && (seen.get(base) ?? 0) > 1) {
        duplicate = true;
        const i = index.get(base) ?? 0;
        index.set(base, i + 1);
        if (i > 0) name = `${base}[${i}]`;
      }
      if (kind === "subform" || kind === "area") {
        if (duplicate && name) throw new Error(`duplicate-named container ${[...chain, name].join(".")}`);
        const next = name ? [...chain, name] : chain;
        if (relevant(next.join("."), scope)) walk(el, next);
      } else if ((kind === "field" || kind === "exclGroup") && name) {
        const som = [...chain, name].join(".");
        const prefix = scope.find((p) => som === p || som.startsWith(p + "."));
        if (prefix !== undefined) found.push({ el, chain, prefix, name, duplicate });
      }
    }
  };
  walk(root, []);

  let lovTable: LovTable | undefined;
  const lov = () => (lovTable ??= loadLov(root));
  const out: Field[] = [];
  for (const { el, chain, prefix, name, duplicate } of found) {
    const somPath = [...chain, name].join(".");
    const uiType = el.localName === "exclGroup" ? "exclGroup" : widgetKind(el, somPath);
    const dataPath = resolveDataPathIn(root, somPath) ?? "";
    // The resolver follows the first match only, so a duplicated bound name cannot be trusted.
    if (duplicate && dataPath) throw new Error(`duplicate-named bound field ${somPath}`);
    out.push({
      somPath,
      dataPath,
      uiType,
      caption: captionOf(el),
      required: nullTestIsError(el),
      maxChars: maxCharsOf(el),
      role: isDerived(el, uiType) ? "derived" : "input",
      section: sectionOf(chain, prefix),
      ...optionsOf(el, uiType, lov),
      ...picturesOf(el),
      sourceSha256: await sha256Hex(serializer.serializeToString(el)),
    });
  }
  return out;
}

/** A subform path matters when it is on the way to a scope prefix or inside one. */
function relevant(path: string, scope: string[]): boolean {
  return scope.some((p) => p === path || p.startsWith(path + ".") || path.startsWith(p + "."));
}

function widgetKind(field: Element, somPath: string): UiType {
  const ui = childElements(field).find((c) => c.localName === "ui");
  const kind = ui ? childElements(ui)[0]?.localName : undefined;
  const mapped = kind ? UI_KINDS[kind] : undefined;
  if (!mapped) throw new Error(`unknown or missing widget "${kind ?? "none"}" at ${somPath}`);
  return mapped;
}

function collapse(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

function captionOf(el: Element): string {
  const caption = childElements(el).find((c) => c.localName === "caption");
  const value = caption && childElements(caption).find((c) => c.localName === "value");
  const text = value && childElements(value).find((c) => c.localName === "text" || c.localName === "exData");
  const fromCaption = text ? collapse(text.textContent ?? "") : "";
  if (fromCaption) return stripMarker(fromCaption);
  const assist = childElements(el).find((c) => c.localName === "assist");
  const speak = assist && childElements(assist).find((c) => c.localName === "speak");
  return speak ? collapse(speak.textContent ?? "") : "";
}

/** The form marks required fields with a leading "*" in the caption text. */
function stripMarker(s: string): string {
  return s.replace(/^\*\s*/, "");
}

function nullTestIsError(el: Element): boolean {
  const validate = childElements(el).find((c) => c.localName === "validate");
  return validate?.getAttribute("nullTest") === "error";
}

function maxCharsOf(el: Element): number | null {
  const value = childElements(el).find((c) => c.localName === "value");
  const text = value && childElements(value).find((c) => c.localName === "text");
  const n = Number(text?.getAttribute("maxChars"));
  return Number.isInteger(n) && n > 0 ? n : null;
}

function isDerived(el: Element, uiType: UiType): boolean {
  if (NEVER_WRITTEN.includes(uiType)) return true;
  const presence = el.getAttribute("presence");
  if (presence === "hidden" || presence === "invisible") return true;
  const access = el.getAttribute("access");
  return access === "protected" || access === "readOnly" || access === "nonInteractive";
}

function sectionOf(chain: string[], prefix: string): string {
  const base = prefix.split(".");
  const below = chain.slice(base.length);
  return below.length ? below.join(".") : base[base.length - 1];
}

function picturesOf(el: Element): { pictures?: Field["pictures"] } {
  const pictures: NonNullable<Field["pictures"]> = {};
  const text = (parent: Element | undefined) => {
    const p = parent && childElements(parent).find((c) => c.localName === "picture");
    return p?.textContent || undefined;
  };
  const ui = childElements(el).find((c) => c.localName === "ui");
  const edit = text(ui && childElements(ui)[0]);
  const display = text(childElements(el).find((c) => c.localName === "format"));
  const data = text(childElements(el).find((c) => c.localName === "bind"));
  if (edit) pictures.edit = edit;
  if (display) pictures.display = display;
  if (data) pictures.data = data;
  return Object.keys(pictures).length ? { pictures } : {};
}

function optionsOf(el: Element, uiType: UiType, lov: () => LovTable): { options?: Option[] } {
  let options: Option[] | null = null;
  if (uiType === "choiceList") options = choiceOptions(el, lov());
  else if (uiType === "exclGroup") options = exclGroupOptions(el, (f) => captionOf(f));
  return options ? { options } : {};
}
