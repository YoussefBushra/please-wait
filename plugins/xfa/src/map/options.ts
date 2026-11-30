// Choice options: LOV script object lookup, static <items>, exclGroup children.
// Design §4.1 and §1.5. Deterministic data lookup only, no script execution.
// Returns null whenever the source is not a shape we can read with certainty.
import type { Element } from "@xmldom/xmldom";
import type { Option } from "../../../../core/schema.ts";
import { childElements, parseXml } from "../datasets.ts";

const LOV_REF = /^xfa\.datasets\.LOVFile\.LOV\.([A-Za-z0-9_]+)\.([A-Za-z0-9_]+)\[\*\]$/;

export type LovTable = Map<string, Option[]>;

/** Parses the `LOV` script object (an XML document held as script text) into
 *  `"<List>.<Item>"` → options. The blank placeholder row (empty lic and empty label) is dropped. */
export function loadLov(templateRoot: Element): LovTable {
  const table: LovTable = new Map();
  const script = Array.from(templateRoot.getElementsByTagName("script")).find(
    (s) => s.getAttribute("name") === "LOV",
  );
  if (!script) return table;
  const lov = parseXml((script.textContent ?? "").trim()).documentElement;
  if (!lov) return table;
  for (const list of childElements(lov)) {
    const byItem = new Map<string, Option[]>();
    for (const item of childElements(list)) {
      const value = item.getAttribute("lic") ?? "";
      const label = (item.textContent ?? "").trim();
      if (value === "" && label === "") continue;
      const name = item.localName ?? "";
      if (!byItem.has(name)) byItem.set(name, []);
      byItem.get(name)!.push({ value, label });
    }
    for (const [name, opts] of byItem) table.set(`${list.localName}.${name}`, opts);
  }
  return table;
}

/** Options for a `choiceList` field, or null when they cannot be read with certainty. */
export function choiceOptions(field: Element, lov: LovTable): Option[] | null {
  const kids = childElements(field);
  const bind = kids.filter((c) => c.localName === "bindItems");
  const statics = kids.filter((c) => c.localName === "items");

  if (bind.length > 1) return null;
  if (bind.length === 1) {
    const b = bind[0];
    if (b.getAttribute("labelRef") !== "$" || b.getAttribute("valueRef") !== "lic") return null;
    const m = LOV_REF.exec(b.getAttribute("ref") ?? "");
    if (!m) return null;
    const opts = lov.get(`${m[1]}.${m[2]}`);
    if (!opts || !opts.length) return null;
    // Static items next to bindItems are ambiguous at runtime. Accept them only when every
    // non-blank static pair is also in the LOV list, so both readings allow the same answers.
    const hasStatic = statics.some((s) => itemTexts(s).some((t) => t.trim() !== ""));
    if (hasStatic) {
      const pairs = staticOptions(statics);
      if (!pairs || !pairs.every((p) => opts.some((o) => o.value === p.value && o.label === p.label))) return null;
    }
    return opts.map((o) => ({ ...o }));
  }
  return staticOptions(statics);
}

/** Static <items>: with a save="1" set, display and save are paired by index; with a single
 *  set, value and label are the same text. Pairs that are blank in both are dropped. */
function staticOptions(sets: Element[]): Option[] | null {
  if (sets.length === 0) return null;
  const save = sets.filter((s) => s.getAttribute("save") === "1");
  const display = sets.filter((s) => s.getAttribute("save") !== "1");
  let labels: string[];
  let values: string[];
  if (sets.length === 1) {
    labels = values = itemTexts(sets[0]);
  } else if (sets.length === 2 && save.length === 1 && display.length === 1) {
    labels = itemTexts(display[0]);
    values = itemTexts(save[0]);
    if (labels.length !== values.length) return null;
  } else {
    return null;
  }
  const out: Option[] = [];
  for (let i = 0; i < values.length; i++) {
    if (values[i].trim() === "" && labels[i].trim() === "") continue;
    out.push({ value: values[i], label: labels[i] });
  }
  return out.length ? out : null;
}

function itemTexts(items: Element): string[] {
  return childElements(items).filter((c) => c.localName === "text").map((c) => c.textContent ?? "");
}

/** exclGroup: one option per child field, value from its <items>, label from its caption. */
export function exclGroupOptions(group: Element, captionOf: (field: Element) => string): Option[] | null {
  const out: Option[] = [];
  for (const f of childElements(group).filter((c) => c.localName === "field")) {
    const items = childElements(f).find((c) => c.localName === "items");
    const texts = items ? itemTexts(items) : [];
    if (texts.length === 0 || texts[0] === "") return null;
    out.push({ value: texts[0], label: captionOf(f) });
  }
  return out.length ? out : null;
}
