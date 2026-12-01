// Binding resolver: converts a template SOM path to an XFA data path.
// Design §4.2 — browser-compatible, no node: imports.
//
// XFA "normal" binding rules implemented here:
//  - Named subforms contribute their name to the data path.
//  - Subforms with <bind match="none"> are transparent (dropped).
//  - Fields with <bind match="none"> have no data path → return null.
//  - exclGroup fields follow the same rules as ordinary fields.
//
// The function takes the template XML string directly so it can run
// without loading the full PDF (useful in tests and the CLI).
import type { Element } from "@xmldom/xmldom";
import { childElements, parseXml } from "../datasets.ts";

/** Returns the datasets slash-path for a template SOM path, or null if the
 *  field/node has no data binding (e.g. buttons, decorative draws). */
export function resolveDataPath(templateXml: string, somPath: string): string | null {
  return resolveDataPathIn(parseXml(templateXml).documentElement!, somPath);
}

/** Same as resolveDataPath, for a template root that is already parsed. */
export function resolveDataPathIn(root: Element, somPath: string): string | null {
  const parts = somPath.split(".");

  // Walk the DOM following the SOM path segments.
  // At each step we look for a child element (subform, field, exclGroup) with the given name.
  let node: Element = root;
  const chain: Array<{ name: string; transparent: boolean }> = [];

  for (let i = 0; i < parts.length; i++) {
    // SOM tells same-named siblings apart as Name[n] (0-based). Under normal binding the n-th
    // same-named template sibling binds the n-th same-named data sibling, so the index carries over.
    const m = /^(.*)\[(\d+)\]$/.exec(parts[i]);
    const name = m ? m[1] : parts[i];
    const index = m ? Number(m[2]) : 0;
    const part = index > 0 ? `${name}[${index}]` : name;
    const child = findChildByName(node, name, index);
    if (!child) return null; // path not found in template → no data path

    const local = child.localName;
    const transparent = isTransparent(child);

    if (local === "field" || local === "exclGroup") {
      // This is a leaf. If it has match="none" itself → no data path.
      if (transparent) return null;
      // The field's own name is the last segment; it's always included.
      chain.push({ name: part, transparent: false });
      break;
    } else {
      // subform (or other container)
      chain.push({ name: part, transparent });
      node = child;
    }
  }

  // Build the slash path: skip transparent (match=none or unnamed) segments.
  const dataParts = chain.filter((s) => !s.transparent).map((s) => s.name);
  if (dataParts.length === 0) return null;
  return dataParts.join("/");
}

/** SOM and normal data binding both see through unnamed subforms (and area/subformSet
 *  wrappers), so their children are searched as if they were the parent's own, in template order. */
function findChildByName(parent: Element, name: string, index = 0): Element | null {
  let seen = 0;
  const walk = (el: Element): Element | null => {
    for (const c of childElements(el)) {
      if (c.getAttribute("name") === name && seen++ === index) return c;
      if (!c.getAttribute("name") && SEE_THROUGH.has(c.localName ?? "")) {
        const found = walk(c);
        if (found) return found;
      }
    }
    return null;
  };
  return walk(parent);
}

const SEE_THROUGH = new Set(["subform", "area", "subformSet"]);

/** A subform is transparent when it has bind match="none". */
function isTransparent(el: Element): boolean {
  for (const c of childElements(el)) {
    if (c.localName === "bind") {
      const match = c.getAttribute("match");
      if (match === "none") return true;
    }
  }
  return false;
}
