// Task K.12 (necropolis-kit K6.3): accessibility of the three built apps, checked in headless
// Chrome on every screen a user reaches (entrance, welcome, every section, review), at phone
// size (390×844), in the default Kiroween theme and, for IMM 5257, the plain theme too.
//
// What is checked, and against what:
//   labels   every focusable control has a non-empty accessible name in Chrome's accessibility
//            tree; every input/select has a <label>; every radio sits in a <fieldset> with a legend
//   focus    real Tab presses reach every visible focusable element exactly in DOM order, focus
//            never lands on a hidden element, no tabindex > 0
//   errors   after a wrong answer and Tab, the control has aria-invalid="true", its accessible
//            description (aria-describedby) is the error text, and that text is in an
//            aria-live region
//   contrast WCAG 2.2 1.4.3 AA: text 4.5:1, large text 3:1, against the colours actually behind
//            the text (document.elementsFromPoint, gradients at their darkest and lightest stop);
//            disabled controls are exempt, as in WCAG
//   targets  44×44 CSS px for every tap target (WCAG 2.5.5 AAA); links inside a sentence are
//            exempt, as in WCAG 2.5.8
// Not checked here: non-text contrast (borders, focus ring), screen-reader speech output, zoom.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { CHROME, openPage, serve, type Page } from "./helpers/chrome.ts";

const skip = CHROME ? false : "no Chrome found: set CHROME_PATH to run the accessibility checks";
const APPS = [
  { ws: "apps/ircc-visa", slug: "imm5257", plain: true, error: { id: "f-form1-Page1-PersonalDetails-Name-FamilyName", type: "R2D2" } },
  { ws: "apps/imm5645", slug: "imm5645", plain: false, error: null, fixedButton: true },
  { ws: "apps/xfdl-demo", slug: "xfdl", plain: false, error: { id: "f-PAGE1-LAST-NAME", type: "" } },
];

// Runs in the page. Marks tabbable elements in DOM order and measures contrast and target sizes.
const AUDIT = String.raw`((openAll) => {
  // checkVisibility also sees content hidden inside a closed <details>.
  const visible = (e) => e.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: true }) && e.getClientRects().length > 0;
  const sel = 'a[href], button, input:not([type=hidden]), select, textarea, summary, [tabindex]';
  const all = [...document.querySelectorAll(sel)].filter((e) => !e.disabled && e.tabIndex >= 0 && visible(e));
  const positive = all.filter((e) => e.tabIndex > 0).map((e) => e.outerHTML.slice(0, 80));
  const seen = new Set(); const tabbable = [];
  for (const e of all) {
    if (e.type === "radio") {
      if (seen.has(e.name)) continue;
      const group = [...document.getElementsByName(e.name)];
      seen.add(e.name); tabbable.push(group.find((r) => r.checked) ?? e); continue;
    }
    tabbable.push(e);
  }
  document.querySelectorAll("[data-tab-i]").forEach((e) => e.removeAttribute("data-tab-i"));
  tabbable.forEach((e, i) => e.setAttribute("data-tab-i", String(i)));

  const labels = [];
  for (const e of document.querySelectorAll("input:not([type=hidden]), select")) {
    if (!(e.id && document.querySelector('label[for="' + e.id + '"]')) && !e.closest("label")) labels.push("no <label>: " + (e.id || e.outerHTML.slice(0, 60)));
    if (e.type === "radio" && !e.closest("fieldset")?.querySelector("legend")?.textContent.trim()) labels.push("radio without fieldset legend: " + e.id);
  }

  // Contrast and target sizes are read with every disclosure open: users can open them.
  const closed = openAll ? [...document.querySelectorAll("details:not([open])")] : [];
  closed.forEach((d) => (d.open = true));
  const rgb = (s) => [...s.matchAll(/rgba?\(([^)]+)\)/g)].map((m) => { const p = m[1].split(/[\s,\/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p[3] ?? 1]; });
  const over = (top, bot) => { const a = top[3]; return [0, 1, 2].map((i) => top[i] * a + bot[i] * (1 - a)).concat(1); };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const backgrounds = (el, x, y) => {
    const stack = document.elementsFromPoint(x, y);
    const from = stack.indexOf(el);
    const layers = [];
    let base = [[255, 255, 255, 1]];
    for (const n of (from >= 0 ? stack.slice(from) : [el])) {
      const cs = getComputedStyle(n);
      if (/gradient/.test(cs.backgroundImage)) { base = rgb(cs.backgroundImage).map((c) => over(c, [255, 255, 255, 1])); break; }
      const c = rgb(cs.backgroundColor)[0];
      if (c && c[3] > 0) { layers.push(c); if (c[3] === 1) { base = [[0, 0, 0, 1]]; break; } }
    }
    return base.map((b) => layers.reduceRight((acc, l) => over(l, acc), b));
  };
  const contrast = [];
  let texts = 0;
  const textEls = [...document.querySelectorAll("body *")].filter((e) =>
    visible(e) && (["INPUT", "SELECT"].includes(e.tagName) ? e.type !== "checkbox" && e.type !== "radio" && e.type !== "file" : [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())));
  for (const e of textEls) {
    if (e.closest(":disabled") || e.closest(".sr-only")) continue;
    const r = e.getClientRects()[0];
    if (r.width <= 1 || r.height <= 1) continue;
    e.scrollIntoView({ block: "center", inline: "nearest" });
    // Sample behind the first line of the glyphs themselves, not the element's box (a centred
    // line in a wide block would otherwise be read at the block's edge).
    let q = e.getClientRects()[0];
    if (!["INPUT", "SELECT"].includes(e.tagName)) {
      const t = [...e.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
      const range = document.createRange(); range.selectNodeContents(t);
      q = range.getClientRects()[0] ?? q;
    }
    const x = Math.min(innerWidth - 1, Math.max(0, q.left + q.width / 2)), y = Math.min(innerHeight - 1, Math.max(0, q.top + q.height / 2));
    const cs = getComputedStyle(e);
    let fg = rgb(cs.color)[0];
    let op = 1; for (let n = e; n; n = n.parentElement) op *= Number(getComputedStyle(n).opacity);
    fg = [fg[0], fg[1], fg[2], fg[3] * op];
    const px = parseFloat(cs.fontSize), large = px >= 24 || (px >= 18.66 && Number(cs.fontWeight) >= 700);
    const need = large ? 3 : 4.5;
    const worst = Math.min(...backgrounds(e, x, y).map((b) => ratio(over(fg, b), b)));
    texts++;
    if (worst < need) contrast.push(worst.toFixed(2) + " < " + need + ": " + JSON.stringify((e.value || e.textContent).trim().slice(0, 50)) + " (" + e.tagName.toLowerCase() + "." + [...e.classList].join(".") + ")");
  }

  const targets = [];
  let tapCount = 0;
  const inSentence = (a) => { const p = a.parentElement; return a.tagName === "A" && p && p.textContent.replace(a.textContent, "").trim().length > 0; };
  for (const e of document.querySelectorAll('a[href], button, input:not([type=hidden]), select, summary, label.button')) {
    if (!visible(e) || e.closest(".sr-only") || e.classList.contains("sr-only") || inSentence(e)) continue;
    const box = (e.type === "checkbox" || e.type === "radio") ? e.closest("label") ?? e : e;
    const r = box.getBoundingClientRect();
    tapCount++;
    if (r.width < 44 - 0.5 || r.height < 44 - 0.5) targets.push(Math.round(r.width) + "×" + Math.round(r.height) + ": " + JSON.stringify((box.textContent || box.id).trim().slice(0, 40)) + " (" + box.tagName.toLowerCase() + "." + [...box.classList].join(".") + ")");
  }
  closed.forEach((d) => (d.open = false));
  scrollTo(0, 0);
  return { tabbable: tabbable.length, positive, labels, contrast, texts, targets, tapCount };
})`;
const runAudit = (openAll: boolean) => page.eval<Audit>(`${AUDIT}(${openAll})`);

interface Audit { tabbable: number; positive: string[]; labels: string[]; contrast: string[]; texts: number; targets: string[]; tapCount: number }
const found = { labels: [] as string[], names: [] as string[], focus: [] as string[], errors: [] as string[], contrast: [] as string[], targets: [] as string[] };
const counts = { screens: 0, controls: 0, texts: 0, taps: 0, errorCases: 0 };
let page: Page;
let close: () => void = () => {};

async function tabOrder(where: string, n: number): Promise<void> {
  await page.eval(`(() => { const s = document.createElement("span"); s.id = "tab-start"; s.tabIndex = -1; document.body.prepend(s); s.focus(); })()`);
  const got: string[] = [];
  for (let i = 0; i < n * 4 + 4 && got.filter((x) => x !== "").length <= n; i++) {
    for (const type of ["keyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
    const at = await page.eval<string>(`(() => { const a = document.activeElement; if (!a || a === document.body) return ""; return a.dataset.tabI ?? ("UNMARKED " + a.outerHTML.slice(0, 70)); })()`);
    if (got[got.length - 1] !== at) got.push(at); // a date input takes several Tab presses (day, month, year)
    if (at === "" && got.length > n) break;
  }
  await page.eval(`document.getElementById("tab-start")?.remove()`);
  const order = got.filter((x) => x !== "");
  const want = Array.from({ length: n }, (_, i) => String(i));
  const firstPass = order.slice(0, n);
  if (JSON.stringify(firstPass) !== JSON.stringify(want)) found.focus.push(`${where}: Tab order ${JSON.stringify(firstPass.slice(0, 12))}… expected 0..${n - 1}`);
  for (const u of order.filter((x) => x.startsWith("UNMARKED"))) found.focus.push(`${where}: focus on a hidden or unexpected element: ${u}`);
}

async function names(where: string): Promise<void> {
  const doc = await page.send("DOM.getDocument", { depth: 0 });
  const q = await page.send("DOM.querySelectorAll", { nodeId: doc.result.root.nodeId, selector: "[data-tab-i], input:not([type=hidden]), select" });
  for (const nodeId of q.result.nodeIds as number[]) {
    const ax = (await page.send("Accessibility.getPartialAXTree", { nodeId, fetchRelatives: false })).result.nodes[0];
    counts.controls++;
    if (!ax || ax.ignored) continue; // sr-only file inputs are named through their visible label
    if (!String(ax.name?.value ?? "").trim()) {
      const html = (await page.send("DOM.getOuterHTML", { nodeId })).result.outerHTML.slice(0, 90);
      found.names.push(`${where}: ${ax.role?.value} without an accessible name: ${html}`);
    }
  }
}

async function audit(where: string): Promise<void> {
  await new Promise((r) => setTimeout(r, 150));
  const a = await runAudit(false);
  const open = await runAudit(true);
  await runAudit(false); // re-mark tabbable elements in the closed state
  a.contrast = open.contrast; a.targets = open.targets; a.texts = open.texts; a.tapCount = open.tapCount;
  counts.screens++; counts.texts += a.texts; counts.taps += a.tapCount;
  found.labels.push(...a.labels.map((x) => `${where}: ${x}`));
  found.focus.push(...a.positive.map((x) => `${where}: tabindex > 0: ${x}`));
  found.contrast.push(...a.contrast.map((x) => `${where}: ${x}`));
  found.targets.push(...a.targets.map((x) => `${where}: ${x}`));
  await names(where);
  await tabOrder(where, a.tabbable);
}

const click = (text: string) => page.eval<boolean>(`(() => { const b = [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === ${JSON.stringify(text)}); b?.click(); return !!b; })()`);

async function errorCase(where: string, id: string, text: string): Promise<void> {
  for (let i = 0; i < 25 && !(await page.eval<boolean>(`!!document.getElementById(${JSON.stringify(id)})`)); i++) await click("Next section");
  await page.eval(`document.getElementById(${JSON.stringify(id)}).focus()`);
  if (text) await page.send("Input.insertText", { text });
  for (const type of ["keyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
  await new Promise((r) => setTimeout(r, 400));
  counts.errorCases++;
  const st = await page.eval<{ invalid: string | null; live: string | null; message: string }>(`(() => { const e = document.getElementById(${JSON.stringify(id)}); const d = document.getElementById(e.getAttribute("aria-describedby") ?? ""); return { invalid: e.getAttribute("aria-invalid"), live: d?.getAttribute("aria-live") ?? null, message: d?.textContent ?? "" }; })()`);
  const doc = await page.send("DOM.getDocument", { depth: 0 });
  const nodeId = (await page.send("DOM.querySelector", { nodeId: doc.result.root.nodeId, selector: `#${id}` })).result.nodeId;
  const ax = (await page.send("Accessibility.getPartialAXTree", { nodeId, fetchRelatives: false })).result.nodes[0];
  const described = String(ax.description?.value ?? "");
  if (st.invalid !== "true") found.errors.push(`${where} ${id}: aria-invalid is ${st.invalid}`);
  if (!st.message.trim()) found.errors.push(`${where} ${id}: no error text after a wrong answer`);
  if (st.live !== "polite" && st.live !== "assertive") found.errors.push(`${where} ${id}: error text is not in an aria-live region`);
  if (!st.message.trim() || described !== st.message) found.errors.push(`${where} ${id}: accessible description is ${JSON.stringify(described)}, error text is ${JSON.stringify(st.message)}`);
  else console.log(`# ${where}: ${id} → aria-invalid=true, described as ${JSON.stringify(described)}`);
}

async function walkApp(app: (typeof APPS)[number], url: string, theme: "kiroween" | "plain"): Promise<void> {
  const tag = `${app.slug}/${theme}`;
  await page.send("Page.navigate", { url });
  await new Promise((r) => setTimeout(r, 1200));
  if (theme === "plain") await click("Use the plain look");
  await audit(`${tag} entrance`);
  await click("Skip");
  await audit(`${tag} welcome`);
  if (app.fixedButton && theme === "kiroween") {
    // The "Choose my filled IMM 5257" button exists only when a signed prefill is in the model
    // (the committed one is unsigned), so the same element is added with the same classes in
    // the same place, and only its contrast and size are read.
    await page.eval(`(() => { const l = document.createElement("label"); l.className = "button secondary wide"; l.textContent = "Choose my filled IMM 5257 E"; document.querySelector(".welcome").append(l); })()`);
    const a = await runAudit(true);
    found.contrast.push(...a.contrast.filter((x) => x.includes("Choose my filled")).map((x) => `${tag} welcome (prefill button): ${x}`));
    found.targets.push(...a.targets.filter((x) => x.includes("Choose my filled")).map((x) => `${tag} welcome (prefill button): ${x}`));
    await page.eval(`document.querySelector(".welcome label.secondary:last-child").remove()`);
  }
  assert.ok(await click("Start"), `${tag}: no Start button (bundled build expected)`);
  await new Promise((r) => setTimeout(r, 400));
  for (let s = 1; s <= 30; s++) {
    await audit(`${tag} section ${s}`);
    if (theme === "plain" && s >= 2) break; // plain theme: entrance, welcome, two sections, review
    if (await click("Next section")) { await new Promise((r) => setTimeout(r, 250)); continue; }
    break;
  }
  if (theme === "plain") { for (let i = 0; i < 25 && await click("Next section"); i++) await new Promise((r) => setTimeout(r, 120)); }
  assert.ok(await click("Review answers"), `${tag}: no Review answers button`);
  await new Promise((r) => setTimeout(r, 300));
  await audit(`${tag} review`);
  if (theme === "kiroween" && app.error) {
    await click("Back to form");
    await page.send("Page.navigate", { url }); await new Promise((r) => setTimeout(r, 1000));
    await click("Skip"); await click("Start"); await new Promise((r) => setTimeout(r, 300));
    await errorCase(tag, app.error.id, app.error.type);
  }
}

before(async () => {
  if (skip) return;
  const root = mkdtempSync(join(tmpdir(), "a11y-apps-"));
  const dirs: Record<string, string> = {};
  for (const app of APPS) {
    const out = join(root, app.slug);
    execFileSync("npm", ["run", "build", "-w", app.ws, "--", "--outDir", out, "--emptyOutDir"], { stdio: "pipe" });
    dirs[`/${app.slug}/`] = out;
  }
  const { origin, server } = await serve(dirs);
  page = await openPage();
  close = () => { page.close(); server.close(); };
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  for (const app of APPS) {
    await walkApp(app, `${origin}/${app.slug}/`, "kiroween");
    if (app.plain) await walkApp(app, `${origin}/${app.slug}/`, "plain");
  }
  assert.deepEqual(page.errors, [], "page errors");
  if (process.env.A11Y_DUMP) (await import("node:fs")).writeFileSync(process.env.A11Y_DUMP, JSON.stringify(found, null, 1));
  console.log(`# checked ${counts.screens} screens: ${counts.controls} controls, ${counts.texts} text elements, ${counts.taps} tap targets, ${counts.errorCases} error cases`);
}, { timeout: 600_000 });
after(() => close());

const report = (list: string[]) => (list.length ? `${list.length} problem(s):\n  ${list.slice(0, 40).join("\n  ")}` : "");

test("labels: every control has an accessible name; inputs have a <label>; radios a fieldset legend", { skip }, () => {
  assert.equal(found.labels.length + found.names.length, 0, report([...found.labels, ...found.names]));
});
test("keyboard: Tab reaches every visible focusable element in DOM order, never a hidden one", { skip }, () => {
  assert.equal(found.focus.length, 0, report(found.focus));
});
test("errors: a wrong answer sets aria-invalid and is the control's description, in a live region", { skip }, () => {
  assert.equal(counts.errorCases, 2);
  assert.equal(found.errors.length, 0, report(found.errors));
});
test("contrast: WCAG AA text contrast on every screen, Kiroween theme (and the prefill button) and plain", { skip }, () => {
  assert.equal(found.contrast.length, 0, report(found.contrast));
});
test("touch targets: every tap target is at least 44×44 CSS px (links inside sentences exempt)", { skip }, () => {
  assert.equal(found.targets.length, 0, report(found.targets));
});
