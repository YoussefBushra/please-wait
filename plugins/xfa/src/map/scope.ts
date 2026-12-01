// Scope walker: finds every template node under the requested SOM prefixes and gives it
// a unique SOM path. Shared by the field table and the source inventory.
// Browser-compatible, no node: imports.
import type { Element } from "@xmldom/xmldom";
import { childElements } from "../datasets.ts";

export type NodeKind = "subform" | "area" | "field" | "exclGroup" | "draw";

export interface ScopeNode {
  el: Element;
  kind: NodeKind;
  /** Unique SOM path. Same-named siblings are told apart as Name[1], Name[2]...
   *  Unnamed containers take their parent's path. */
  somPath: string;
  /** Named ancestors (not including the node itself). */
  chain: string[];
  /** The scope prefix this node falls under. */
  prefix: string;
  /** True for the Yes/No child fields of an exclGroup. */
  inExclGroup: boolean;
  /** True when a same-named sibling exists (first match resolvers cannot be trusted). */
  duplicate: boolean;
}

const KINDS: string[] = ["subform", "area", "field", "exclGroup", "draw"];

/** All nodes at or under the scope prefixes, in document order. */
export function collectScope(root: Element, scope: string[]): ScopeNode[] {
  const out: ScopeNode[] = [];

  const walk = (container: Element, chain: string[], inExclGroup: boolean) => {
    const kids = childElements(container).filter((c) => KINDS.includes(c.localName ?? ""));
    const seen = new Map<string, number>();
    for (const el of kids) {
      const n = el.getAttribute("name");
      if (n) seen.set(n, (seen.get(n) ?? 0) + 1);
    }
    const index = new Map<string, number>();
    for (const el of kids) {
      const kind = el.localName as NodeKind;
      const base = el.getAttribute("name");
      let name = base;
      let duplicate = false;
      if (base && (seen.get(base) ?? 0) > 1) {
        duplicate = true;
        const i = index.get(base) ?? 0;
        index.set(base, i + 1);
        if (i > 0) name = `${base}[${i}]`;
      }
      const own = name ? [...chain, name] : chain;
      const somPath = own.join(".");
      const prefix = scope.find((p) => somPath === p || somPath.startsWith(p + "."));
      const isContainer = kind === "subform" || kind === "area";
      // Same-named static copies are told apart by SOM index (binding.ts resolves Name[n] to the
      // n-th data group). A repeating subform (<occur max> other than 1) has instances that exist
      // only at run time, which a static model cannot address: fail closed.
      if (isContainer && repeats(el)) throw new Error(`repeating subform ${somPath} (occur max ${occurMax(el)}) is not supported`);
      if (prefix !== undefined && (name || isContainer)) {
        out.push({ el, kind, somPath, chain, prefix, inExclGroup, duplicate });
      }
      if (isContainer) {
        if (relevant(somPath, scope)) walk(el, own, false);
      } else if (kind === "exclGroup" && name && prefix !== undefined) {
        walk(el, own, true);
      }
    }
  };
  walk(root, [], false);
  return out;
}

/** A path matters when it is on the way to a scope prefix or inside one. */
function relevant(path: string, scope: string[]): boolean {
  return scope.some((p) => p === path || p.startsWith(path + ".") || path.startsWith(p + "."));
}

function occurMax(el: Element): string {
  const occur = childElements(el).find((c) => c.localName === "occur");
  return occur?.getAttribute("max") ?? "1";
}

/** XFA <occur>: max defaults to 1; -1 means unlimited. */
function repeats(el: Element): boolean {
  return occurMax(el) !== "1";
}
