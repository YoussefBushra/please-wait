// A small simulation of the XFA scripting model, for development and tests only (never in the
// apps). It loads the form's own script objects unchanged into node:vm, builds the form tree
// from the template, merges the datasets of a filled PDF, then does what Adobe Reader does on open
// and on Validate, as far as this model goes:
//   1. initialize events (order configurable: Reader's exact order is not documented here),
//   2. calculate scripts, 3. ready@$form and docReady@$host (the form's "restore deltas" code;
//      a datasets-only export has no deltas, so presence stays as in the template),
//   4. validateForm.validateCompletedForm().
// It records every message box, every value a script clears or changes (with the function that
// did it), and, at the end, every visible required field that is empty.
//
// What it does not model: Reader's form-state packet (deltas), layout, fonts, rendering, user
// events (click/exit/change), barcodes, and any XFA property a script reads that is not
// implemented below (reads of unknown properties return an inert object, and are counted).
import type { Element } from "@xmldom/xmldom";
import vm from "node:vm";
import { childElements, parseXml } from "../plugins/xfa/src/datasets.ts";

type Value = string | null;
const KINDS = new Set(["subform", "field", "exclGroup", "area", "subformSet", "draw"]);

export interface SimReport {
  messages: string[];
  changes: { field: string; from: Value; to: Value; by: string }[];
  requiredEmpty: string[];
  markedIncorrect: string[];
  markedRequired: string[];
  firstFields: string[];
  globFirstField: string;
  result: unknown;
  errors: string[];
  unknownProps: Record<string, number>;
}

interface SimNode {
  name: string;
  kind: string;
  el: Element;
  parent: SimNode | null;
  children: SimNode[];
  som: string;
  presence: string;
  access: string;
  mandatory: string;
  rawValue: Value;
  items: { text: string; value: string }[];
  dataPath: string | null;
  vars: Map<string, { value: string }>;
}

/** Inert stand-in for any property chain the model does not implement (borders, fonts…). */
function sink(counter: Record<string, number>, key: string): unknown {
  counter[key] = (counter[key] ?? 0) + 1;
  const f = function () { return sink(counter, key + "()"); };
  return new Proxy(f, {
    get: (_t, p) => (p === Symbol.toPrimitive ? () => "" : p === "toString" ? () => "" : p === "length" ? 0 : sink(counter, `${key}.${String(p)}`)),
    set: () => true,
    apply: () => sink(counter, key + "()"),
  });
}

export function simulate(templateXml: string, opts: { initOrder: "pre" | "post"; dataPathOf: (som: string) => string | null; valueAt: (dataPath: string) => string | undefined }): SimReport {
  const root = parseXml(templateXml).documentElement!;
  const form1El = childElements(root).find((c) => c.localName === "subform" && c.getAttribute("name") === "form1")!;
  const report: SimReport = { messages: [], changes: [], requiredEmpty: [], markedIncorrect: [], markedRequired: [], firstFields: [], globFirstField: "", result: undefined, errors: [], unknownProps: {} };
  let currentFn = "load";
  let currentNode: SimNode | null = null; // the container whose script is running (xfa.resolveNode is relative to it)

  // ── Form tree from the template (names follow the model's SOM paths: Name[n] for n > 0) ──
  const build = (el: Element, parent: SimNode | null, som: string): SimNode => {
    const ui = childElements(el).find((c) => c.localName === "ui");
    const validate = childElements(el).find((c) => c.localName === "validate");
    const node: SimNode = {
      name: el.getAttribute("name") ?? "", kind: el.localName ?? "", el, parent, children: [], som,
      presence: el.getAttribute("presence") ?? "visible", access: el.getAttribute("access") ?? "open",
      mandatory: validate?.getAttribute("nullTest") ?? "disabled", rawValue: null, items: [], dataPath: null, vars: new Map(),
    };
    if (node.kind === "field") {
      node.dataPath = opts.dataPathOf(som);
      const itemsEls = childElements(el).filter((c) => c.localName === "items");
      const texts = (e?: Element) => (e ? childElements(e).map((c) => c.textContent ?? "") : []);
      const shown = itemsEls.find((e) => e.getAttribute("save") !== "1") ?? itemsEls[0];
      const saved = itemsEls.find((e) => e.getAttribute("save") === "1") ?? shown;
      const t = texts(shown), v = texts(saved);
      node.items = v.map((value, i) => ({ text: t[i] ?? value, value }));
      void ui;
    }
    const vars = childElements(el).find((c) => c.localName === "variables");
    for (const v of vars ? childElements(vars) : []) if (v.localName === "text") node.vars.set(v.getAttribute("name")!, { value: v.textContent ?? "" });
    const kids = childElements(el).filter((c) => KINDS.has(c.localName ?? ""));
    const seen = new Map<string, number>();
    for (const c of kids) {
      const n = c.getAttribute("name");
      let childSom = som;
      if (n) { const i = seen.get(n) ?? 0; seen.set(n, i + 1); childSom = `${som}.${i ? `${n}[${i}]` : n}`; }
      node.children.push(build(c, node, childSom));
    }
    return node;
  };
  const form1 = build(form1El, null, "form1");
  const all: SimNode[] = [];
  (function walk(n: SimNode) { all.push(n); n.children.forEach(walk); })(form1);
  const bySom = new Map(all.filter((n) => n.name).map((n) => [n.som, n]));

  // Named children, seeing through unnamed containers.
  const named = (n: SimNode): SimNode[] => n.children.flatMap((c) => (c.name ? [c] : named(c)));
  const child = (n: SimNode, name: string, index = 0): SimNode | undefined => named(n).filter((c) => c.name === name)[index];

  // ── Data merge ────────────────────────────────────────────────────────────────────────────
  for (const n of all) if (n.kind === "field" || n.kind === "exclGroup") {
    const dp = n.kind === "exclGroup" ? opts.dataPathOf(n.som) : n.dataPath;
    n.dataPath = dp;
    const v = dp ? opts.valueAt(dp) : undefined;
    n.rawValue = v === undefined || v === "" ? null : v;
  }
  const groupOf = (n: SimNode) => (n.parent?.kind === "exclGroup" ? n.parent : null);
  const onValue = (n: SimNode) => n.items[0]?.value ?? "1";
  const offValue = (n: SimNode) => n.items[1]?.value ?? null;

  const getRaw = (n: SimNode): Value => {
    const g = groupOf(n);
    if (g) return g.rawValue === onValue(n) ? onValue(n) : offValue(n);
    return n.rawValue;
  };
  const setRaw = (n: SimNode, v: unknown) => {
    const to: Value = v === null || v === undefined || v === "" ? null : String(v);
    const g = groupOf(n);
    const target = g ?? n;
    const before = target.rawValue;
    if (g) { if (to === onValue(n)) g.rawValue = to; else if (g.rawValue === onValue(n)) g.rawValue = null; }
    else n.rawValue = to;
    if (before !== target.rawValue) report.changes.push({ field: target.som, from: before, to: target.rawValue, by: currentFn });
  };
  const visible = (n: SimNode | null): boolean => !n || (n.presence === "visible" && visible(n.parent));

  // ── Script objects and globals ───────────────────────────────────────────────────────────
  const objects = new Map<string, Record<string, unknown>>();
  const scriptVars = form1.vars; // globFirstField etc.
  const lovDoc = (() => {
    const lov = childElements(childElements(form1El).find((c) => c.localName === "variables")!).find((c) => c.localName === "script" && c.getAttribute("name") === "LOV");
    return lov ? parseXml(lov.textContent ?? "<LOV/>").documentElement : null;
  })();

  const proxies = new Map<SimNode, unknown>();
  const resolve = (from: SimNode, som: string): SimNode | null => {
    let path = som.replace(/^xfa\[0\]\./, "xfa.").replace(/^xfa\.form\[0\]\./, "xfa.form.");
    path = path.replace(/^xfa\.form\./, "").replace(/\[0\]/g, "");
    let segs = path.split(".").filter(Boolean);
    let at: SimNode | null;
    if (segs[0] === "form1") { at = form1; segs = segs.slice(1); }
    else {
      // relative: search from `from` upward for the first segment
      at = null;
      for (let s: SimNode | null = from; s && !at; s = s.parent) {
        const m = /^(.*)\[(\d+)\]$/.exec(segs[0]);
        const hit = child(s, m ? m[1] : segs[0], m ? Number(m[2]) : 0);
        if (hit) { at = hit; segs = segs.slice(1); }
      }
      if (!at) return null;
    }
    for (const seg of segs) {
      if (seg === "#choiceList" || seg.startsWith("#")) return null;
      const m = /^(.*)\[(\d+)\]$/.exec(seg);
      const nxt: SimNode | undefined = child(at!, m ? m[1] : seg, m ? Number(m[2]) : 0);
      if (!nxt) return null;
      at = nxt;
    }
    return at;
  };

  const nodeProxy = (n: SimNode): unknown => {
    if (proxies.has(n)) return proxies.get(n);
    const p = new Proxy({} as Record<string, unknown>, {
      get: (_t, key) => {
        if (typeof key === "symbol") return key === Symbol.toPrimitive ? () => n.som : undefined;
        switch (key) {
          case "rawValue": return getRaw(n);
          case "isNull": return getRaw(n) === null;
          case "value": return n.vars.size ? undefined : getRaw(n);
          case "formattedValue": { const r = getRaw(n); return n.items.find((i) => i.value === r)?.text ?? r ?? ""; }
          case "presence": return n.presence;
          case "access": return n.access;
          case "mandatory": return n.mandatory;
          case "name": return n.name;
          case "className": return n.kind;
          case "somExpression": return "xfa[0].form[0]." + n.som.split(".").map((s) => (/\]$/.test(s) ? s : s + "[0]")).join(".");
          case "parent": return n.parent ? nodeProxy(n.parent) : null;
          case "length": return n.items.length;
          case "selectedIndex": return n.items.findIndex((i) => i.value === getRaw(n));
          case "resolveNode": return (som: string) => { const r = resolve(n, som); return r ? nodeProxy(r) : null; };
          case "clearItems": return () => { n.items = []; };
          case "addItem": return (text: string, value?: string) => { n.items.push({ text: String(text), value: String(value ?? text) }); };
          case "boundItem": return (text: string) => n.items.find((i) => i.text === text)?.value ?? text;
          case "getDisplayItem": return (i: number) => n.items[i]?.text ?? null;
          case "getSaveItem": return (i: number) => n.items[i]?.value ?? null;
          case "execEvent": return (activity: string) => runEvent(n, activity);
          case "execCalculate": return () => runCalculate(n);
          case "execInitialize": return () => runEvent(n, "initialize");
          case "execValidate": return () => true;
          case "getDeltas": return () => ({ length: 0, item: () => null });
          case "nodes": return { length: n.children.length, item: (i: number) => nodeProxy(n.children[i]) };
          case "toString": return () => n.som;
        }
        const v = n.vars.get(key);
        if (v) return v;
        const c = child(n, key);
        if (c) return nodeProxy(c);
        return sink(report.unknownProps, `${n.kind}.${key}`);
      },
      set: (_t, key, v) => {
        if (key === "rawValue" || key === "value") setRaw(n, v);
        else if (key === "presence") n.presence = String(v);
        else if (key === "access") n.access = String(v);
        else if (key === "mandatory") n.mandatory = String(v);
        else if (key === "selectedIndex") setRaw(n, Number(v) >= 0 ? n.items[Number(v)]?.value ?? null : null);
        return true;
      },
    });
    proxies.set(n, p);
    return p;
  };

  // LOV dataset access for LOVUtils.setDDLFromLOV: xfa.resolveNodes("xfa.datasets.LOVFile.LOV.<List>.<Item>[*]")
  let lovLoaded = false; // xfa.datasets.LOVFile exists only after LOVUtils.initLOV (form1's initialize)
  const lovNodes = (path: string) => {
    if (!lovLoaded) return { length: 0, item: () => undefined };
    const m = /^xfa\.datasets\.LOVFile\.LOV\.(\w+)\.(\w+)\[\*\]$/.exec(path);
    const list = m && lovDoc ? childElements(lovDoc).find((c) => c.localName === m[1]) : undefined;
    const items = list ? childElements(list).filter((c) => c.localName === m![2]) : [];
    const wrap = items.map((e) => ({ lic: { value: e.getAttribute("lic") ?? "" }, value: (e.textContent ?? "") || null }));
    return { length: wrap.length, item: (i: number) => wrap[i] };
  };
  const xfa = {
    resolveNode: (som: string) => { const r = (currentNode && !/^(xfa|form1)\b/.test(som) ? resolve(currentNode, som) : null) ?? resolve(form1, som); return r ? nodeProxy(r) : null; },
    resolveNodes: (som: string) => {
      if (som.startsWith("xfa.datasets.LOVFile")) return lovNodes(som);
      const base = som.replace(/\[\*\]$/, "");
      const last = base.split(".").pop()!;
      const parent = resolve(form1, base.split(".").slice(0, -1).join("."));
      const list = parent ? named(parent).filter((c) => c.name === last) : [];
      return { length: list.length, item: (i: number) => nodeProxy(list[i]) };
    },
    host: {
      messageBox: (msg: string) => { report.messages.push(`[${currentFn}] ${String(msg)}`); return 4; },
      setFocus: () => {}, resetData: () => {}, print: () => {}, numPages: 5, name: "Acrobat", version: "sim", currentPage: 0,
    },
    layout: { page: () => 1, pageCount: () => 5, absPage: () => 0 },
    datasets: { resolveNode: (k: string) => (k === "LOVFile" && !lovLoaded ? null : { loadXML: () => { lovLoaded = true; } }), createNode: () => ({ loadXML: () => { lovLoaded = true; } }), nodes: { append: () => {} }, data: sink(report.unknownProps, "datasets.data") },
    form: {} as unknown,
    log: { message: () => {} },
    event: { newText: "", prevText: "", change: "" },
  };
  (xfa as { form: unknown }).form = new Proxy({}, { get: (_t, k) => (k === "form1" ? nodeProxy(form1) : k === "resolveNode" ? xfa.resolveNode : k === "nodes" ? { item: () => nodeProxy(form1) } : k === "createNode" ? () => sink(report.unknownProps, "form.createNode()") : undefined) });

  const context = vm.createContext({ console: { show() {}, println: (s: string) => report.errors.push(`console: ${s}`) }, app: { runtimeHighlight: false, alert: (m: string) => { report.messages.push(`[app.alert] ${m}`); } } });
  /** A scope for script text: names resolve to the node's children (up the tree), then form1's
   *  variables and script objects, then xfa/app/console and JavaScript itself. */
  const scopeFor = (n: SimNode) => new Proxy({}, {
    has: (_t, k) => {
      if (typeof k !== "string") return false;
      if (["xfa", "this"].includes(k)) return k === "xfa";
      for (let s: SimNode | null = n; s; s = s.parent) if (child(s, k)) return true;
      return objects.has(k) || scriptVars.has(k);
    },
    get: (_t, k) => {
      if (k === Symbol.unscopables) return undefined;
      if (k === "xfa") return xfa;
      if (typeof k !== "string") return undefined;
      for (let s: SimNode | null = n; s; s = s.parent) { const c = child(s, k); if (c) return nodeProxy(c); }
      return objects.get(k) ?? scriptVars.get(k);
    },
    set: () => false,
  });
  vm.runInContext("this.__compile = function (src, scope, self) { return new Function('__scope', 'with (__scope) { return (function () {' + src + '\\n}).call(this); }').call(self, scope); }", context);
  const compile = (src: string, n: SimNode, self: unknown) => (context as { __compile: (s: string, sc: unknown, self: unknown) => unknown }).__compile(src, scopeFor(n), self);

  // Script objects: run each source once; collect its function declarations by name.
  const varsEl = childElements(childElements(form1El).find((c) => c.localName === "variables")!);
  for (const s of varsEl.filter((c) => c.localName === "script" && c.getAttribute("name") !== "LOV")) {
    const name = s.getAttribute("name")!;
    const src = s.textContent ?? "";
    const fns = [...new Set([...src.matchAll(/^\s*function\s+(\w+)\s*\(/gm)].map((m) => m[1]))];
    const obj: Record<string, unknown> = {};
    objects.set(name, obj);
    const body = `${src}\nreturn { ${fns.map((f) => `${f}: typeof ${f} === "function" ? ${f} : undefined`).join(", ")} };`;
    try {
      const fnsObj = compile(body, form1, undefined) as Record<string, (...a: unknown[]) => unknown>;
      for (const [k, f] of Object.entries(fnsObj)) {
        if (typeof f !== "function") continue;
        obj[k] = function (this: unknown, ...a: unknown[]) { const prev = currentFn; currentFn = `${name}.${k}`; try { return f.apply(obj, a); } finally { currentFn = prev; } };
      }
    } catch (e) { report.errors.push(`script object ${name}: ${(e as Error).message}`); }
  }
  objects.set("LOV", { value: "" });
  // Record each field the form names as the first problem (globFirstField, what Reader reports).
  { let v = scriptVars.get("globFirstField")!.value;
    scriptVars.set("globFirstField", { get value() { return v; }, set value(x: string) { if (x) report.firstFields.push(`${String(x).replace(/\[0\]/g, "").replace(/^xfa\.form\./, "")} (during ${currentFn})`); v = x; } }); }
  // Record which fields the form's own colour code marks as incorrect or required.
  const color = objects.get("color")!;
  for (const [k, list] of [["markIncorrect", report.markedIncorrect], ["markRequired", report.markedRequired]] as const) {
    const f = color[k] as ((o: unknown) => unknown) | undefined;
    if (f) color[k] = (o: { somExpression?: string }) => { list.push(String(o?.somExpression ?? o).replace(/\[0\]/g, "").replace(/^xfa\.form\./, "")); return f(o); };
  }

  const scriptOf = (n: SimNode, activity: string, ref?: string) => {
    const ev = childElements(n.el).find((c) => c.localName === "event" && c.getAttribute("activity") === activity && (ref === undefined || c.getAttribute("ref") === ref));
    const s = ev && childElements(ev).find((c) => c.localName === "script");
    return s && (s.getAttribute("contentType") ?? "application/x-javascript").includes("javascript") ? s.textContent ?? "" : "";
  };
  const run = (n: SimNode, label: string, src: string) => {
    if (!src.trim()) return undefined;
    const prev = currentFn, prevNode = currentNode; currentFn = `${n.som}|${label}`; currentNode = n;
    try { return compile(src, n, nodeProxy(n)); }
    catch (e) { report.errors.push(`${n.som}|${label}: ${(e as Error).message}`); return undefined; }
    finally { currentFn = prev; currentNode = prevNode; }
  };
  const runEvent = (n: SimNode, activity: string) => run(n, `event:${activity}`, scriptOf(n, activity));
  const runCalculate = (n: SimNode) => {
    const c = childElements(n.el).find((x) => x.localName === "calculate");
    const s = c && childElements(c).find((x) => x.localName === "script");
    if (!s || !(s.getAttribute("contentType") ?? "application/x-javascript").includes("javascript")) return;
    const v = run(n, "calculate", `return eval(${JSON.stringify(s.textContent ?? "")});`);
    if (v !== undefined) setRaw(n, v);
  };

  // ── Open: initialize, calculate, ready, docReady ─────────────────────────────────────────
  const order = opts.initOrder === "pre" ? all : [...all].reverse();
  for (const n of order) runEvent(n, "initialize");
  for (const n of all) runCalculate(n);
  for (const n of all) run(n, "ready@$form", scriptOf(n, "ready", "$form"));
  run(form1, "docReady@$host", scriptOf(form1, "docReady", "$host"));

  // ── Validate (the Validate button's own call) ────────────────────────────────────────────
  scriptVars.get("globValidatePressed")!.value = "true";
  currentFn = "Validate";
  try { report.result = (objects.get("validateForm")!.validateCompletedForm as () => unknown)(); }
  catch (e) { report.errors.push(`validateCompletedForm: ${(e as Error).message}`); }
  report.globFirstField = scriptVars.get("globFirstField")?.value ?? "";
  for (const n of all) if ((n.kind === "field" || n.kind === "exclGroup") && n.mandatory === "error" && visible(n) && getRaw(n) === null && !groupOf(n)) report.requiredEmpty.push(n.som);
  void bySom;
  return report;
}
