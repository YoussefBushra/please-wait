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
import { collectScope } from "./scope.ts";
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

const NEVER_WRITTEN: UiType[] = ["button", "barcode", "signature"];

/** Fields and exclGroups under the scope prefixes, in template order.
 *  An exclGroup is one entry; its Yes/No child fields are not listed. */
export async function extractFields(templateXml: string, scope: string[]): Promise<Field[]> {
  const root = parseXml(templateXml).documentElement!;
  const serializer = new XMLSerializer();
  const found = collectScope(root, scope).filter(
    (n) => (n.kind === "field" || n.kind === "exclGroup") && !n.inExclGroup,
  );

  let lovTable: LovTable | undefined;
  const lov = () => (lovTable ??= loadLov(root));
  const out: Field[] = [];
  for (const { el, somPath, chain, prefix, duplicate } of found) {
    const uiType = el.localName === "exclGroup" ? "exclGroup" : widgetKind(el, somPath);
    const dataPath = resolveDataPathIn(root, somPath) ?? "";
    // Same-named siblings resolve by SOM index (binding.ts); a duplicate that still fails to
    // resolve while bound is a template shape we do not understand.
    if (duplicate && dataPath === "" && el.localName !== "exclGroup" && widgetKind(el, somPath) !== "button" && !hasMatchNone(el)) {
      throw new Error(`duplicate-named field ${somPath} has no data path`);
    }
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

function widgetKind(field: Element, somPath: string): UiType {
  const ui = childElements(field).find((c) => c.localName === "ui");
  // <ui> may carry <picture> or <extras> before the widget element.
  const kids = ui ? childElements(ui).filter((c) => c.localName !== "picture" && c.localName !== "extras") : [];
  const kind = kids[0]?.localName;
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
  // The edit picture sits in the widget element, or directly in <ui>.
  const edit = text(ui) ?? text(ui && childElements(ui).find((c) => c.localName !== "picture"));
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
  else if (uiType === "checkButton") options = checkButtonOptions(el);
  return options ? { options } : {};
}

function hasMatchNone(el: Element): boolean {
  return childElements(el).some((c) => c.localName === "bind" && c.getAttribute("match") === "none");
}

/** XFA checkButton <items>: first value = on, second = off, optional third = neutral (XFA 3.3
 *  checkButton). The app offers on and off only. */
function checkButtonOptions(el: Element): Option[] | null {
  const items = childElements(el).find((c) => c.localName === "items");
  const vals = items ? childElements(items).map((c) => (c.textContent ?? "").trim()) : [];
  if (vals.length < 2 || vals[0] === "" || vals[1] === "" || vals[0] === vals[1]) return null;
  return [{ value: vals[0], label: "Yes" }, { value: vals[1], label: "No" }];
}
