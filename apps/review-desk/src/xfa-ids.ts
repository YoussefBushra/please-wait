// Maps pdf.js's XFA HTML to the interaction model's SOM paths. Pure, no pdf.js import.

export interface XfaNode { name?: string; attributes?: Record<string, unknown> & { class?: string[]; id?: string; xfaName?: string }; children?: XfaNode[] }

/** SOM path of every pdf.js XFA field id: named subforms, fields and exclusion groups, with
 *  [n] for the n-th same-named sibling (as the interaction model writes it). */
export function xfaFieldIds(root: XfaNode): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const walk = (n: XfaNode, chain: string[], seen: Map<string, number>) => {
    const a = n.attributes ?? {};
    const cls = (a.class ?? []).join(" ");
    const named = typeof a.xfaName === "string" && /\bxfa(Subform|Field|Exclgroup)\b/.test(cls);
    let next = chain;
    let childSeen = seen;
    if (named) {
      const key = a.xfaName as string;
      const i = seen.get(key) ?? 0;
      seen.set(key, i + 1);
      next = [...chain, i ? `${key}[${i}]` : key];
      childSeen = new Map();
      if (/\bxfa(Field|Exclgroup)\b/.test(cls) && a.id) {
        const som = next.join(".");
        out.set(som, [...(out.get(som) ?? []), a.id]);
      }
    }
    for (const c of n.children ?? []) walk(c, next, childSeen);
  };
  walk(root, [], new Map());
  return out;
}
