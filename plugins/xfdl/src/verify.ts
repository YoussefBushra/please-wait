// verify verb of the XFDL plugin: only the <value> elements of written items may differ, and
// every written value must read back (necropolis-kit K3.5). Browser-compatible.
import type { Check } from "../../../core/schema.ts";
import { readXfdl, type XfdlForm } from "./reader.ts";

/** The document with the direct <value> child of each listed item removed. */
function skeleton(form: XfdlForm, paths: Set<string>, whole: Set<string>): string {
  const cuts: [number, number][] = [];
  for (const p of form.pages) {
    for (const it of p.items) {
      const key = `${p.sid}.${it.sid}`;
      if (!paths.has(key)) continue;
      if (whole.has(key)) { cuts.push([it.node.start, it.node.end]); continue; }
      const v = it.node.children.find((c) => c.name === "value");
      if (v) cuts.push([v.start, v.end]);
      else if (it.node.empty) cuts.push([it.node.start, it.node.end]);
    }
  }
  cuts.sort((a, b) => b[0] - a[0]);
  let s = form.text;
  for (const [a, b] of cuts) s = s.slice(0, a) + s.slice(b);
  return s;
}

export async function verifyXfdl(original: Uint8Array, filled: Uint8Array, written: Record<string, string>): Promise<Check[]> {
  const checks: Check[] = [];
  let a: XfdlForm, b: XfdlForm;
  try {
    a = readXfdl(original);
    b = readXfdl(filled);
  } catch (e) {
    return [{ name: "output parses as XFDL", ok: false, detail: (e as Error).message }];
  }
  checks.push({ name: "output parses as XFDL", ok: true, detail: `${b.pages.length} pages` });
  const paths = new Set(Object.keys(written));
  // An item that was empty-tagged in the original is replaced whole; compare it without its tags.
  const emptyItems = new Set<string>();
  for (const p of a.pages) for (const it of p.items) if (it.node.empty && paths.has(`${p.sid}.${it.sid}`)) emptyItems.add(`${p.sid}.${it.sid}`);
  // Items that were empty elements (<field sid="X"/>) gain a body; they are compared by name only.
  const same = skeleton(a, paths, emptyItems) === skeleton(b, paths, emptyItems);
  checks.push({ name: "only <value> elements of written items changed", ok: same, detail: `${paths.size} items written` });
  for (const key of emptyItems) {
    const [pg, sid] = key.split(".");
    const ia = a.pages.find((p) => p.sid === pg)?.items.find((i) => i.sid === sid);
    const ib = b.pages.find((p) => p.sid === pg)?.items.find((i) => i.sid === sid);
    const ok = !!ia && !!ib && ia.type === ib.type && ib.node.children.length === 1 && ib.node.children[0].name === "value";
    checks.push({ name: `empty item ${key} gained only a <value>`, ok, detail: ib ? ib.type : "missing" });
  }
  const readBack = new Map<string, string>();
  for (const p of b.pages) for (const it of p.items) readBack.set(`${p.sid}.${it.sid}`, it.value);
  for (const [path, want] of Object.entries(written)) {
    const got = readBack.get(path);
    checks.push({ name: `value ${path}`, ok: got === want, detail: JSON.stringify(got) });
  }
  return checks;
}

// Scaffold signature kept for the generated CLI.
export async function verify(original: Uint8Array, filled: Uint8Array, values: Record<string, string>) {
  return verifyXfdl(original, filled, values);
}
