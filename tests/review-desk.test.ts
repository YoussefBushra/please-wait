// The review desk (apps/review-desk, branch review-desk): report counts from the real models,
// intake of blank and filled files, wording copied verbatim from the three apps, the judge
// sample, and the built product in headless Chrome: start → fill → review → write-back, with
// failures marked on the form and keyed to the list, only failures open, Government of Canada
// symbols hidden, and the written file keeping the original bytes.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, before, test } from "node:test";
import { evaluate } from "../core/rule-engine.ts";
import { parseModel, type InteractionModel } from "../core/schema.ts";
import { prepareXfa } from "../plugins/xfa/src/prepare.ts";
import { verifyFill } from "../plugins/xfa/src/verify.ts";
import { identify } from "../apps/review-desk/src/intake.ts";
import { buildReport } from "../apps/review-desk/src/report.ts";
import { DEMO_BUTTON } from "../core/ui/app.ts";
import { buildApp } from "../tools/build-app.ts";
import { CHROME, openPage, serve, type Page } from "../tools/chrome.ts";
import { VALUES } from "./helpers/imm-values.ts";

const load = (p: string) => parseModel(JSON.parse(readFileSync(p, "utf8")) as InteractionModel);
const M5257 = load("fixtures/imm5257/interaction_model.json");
const M5645 = load("fixtures/imm5645/interaction_model.json");
const MXFDL = load("fixtures/xfdl/interaction_model.json");
const BLANK = new Uint8Array(readFileSync("fixtures/imm5257/imm5257e.pdf"));
const now = new Date(2026, 11, 2, 12);

test("report summary for IMM 5257 is the verified count: 573 rules, 205 run, 368 not run", () => {
  const r = buildReport(M5257, evaluate(M5257, {}, { now }));
  assert.deepEqual([r.total, r.run, r.notRun], [573, 205, 368]);
  assert.ok(r.failing > 0, "a blank form fails its required fields");
  const lines = r.groups.flatMap((g) => g.lines);
  assert.equal(lines.filter((l) => l.outcome !== "fail").length + r.failing, 573, "every rule is on exactly one line, failing rules once per failure");
  assert.equal(lines.filter((l) => l.outcome === "not-run").length, 368);
  for (const g of r.groups) {
    const firstNonFail = g.lines.findIndex((l) => l.outcome !== "fail");
    assert.ok(firstNonFail === -1 || g.lines.slice(firstNonFail).every((l) => l.outcome !== "fail"), `${g.title}: failures first`);
  }
});

test("report: the judge-demo answers fail nothing; one wrong answer fails with the form's own wording", () => {
  assert.equal(buildReport(M5257, evaluate(M5257, VALUES, { now })).failing, 0);
  const r = buildReport(M5257, evaluate(M5257, { ...VALUES, "form1.Page1.PersonalDetails.Name.FamilyName": "R2D2" }, { now }));
  const fail = r.groups.flatMap((g) => g.lines).filter((l) => l.outcome === "fail");
  assert.equal(fail.length, 1);
  assert.match(fail[0].explanation, /letters, spaces, hyphens and apostrophes/);
  assert.ok(r.failedFields.has("form1.Page1.PersonalDetails.Name.FamilyName"));
  assert.ok(fail[0].rule.scriptHash.length === 64, "the line carries the rule's citation");
});

test("report counts for the other forms come from their models", () => {
  const a = buildReport(M5645, evaluate(M5645, {}, { now }));
  assert.deepEqual([a.total, a.run, a.notRun], [M5645.rules.length, M5645.rules.filter((x) => x.status === "supported").length, 0]);
  const b = buildReport(MXFDL, evaluate(MXFDL, {}, { now }));
  assert.equal(b.total, MXFDL.rules.length);
});

test("intake: the blank form by hash; a filled copy gives back the untouched original and its answers", async () => {
  const models = [M5257, M5645, MXFDL];
  const blank = await identify(BLANK, models);
  assert.equal(blank?.formIndex, 0);
  assert.equal(blank?.filled, false);
  const filled = (await prepareXfa(BLANK, M5257, VALUES, { now })).pdf;
  const hit = await identify(filled, models);
  assert.equal(hit?.filled, true);
  assert.equal(hit?.original.length, BLANK.length);
  assert.ok(hit!.original.every((b, i) => b === BLANK[i]));
  for (const [k, v] of Object.entries(VALUES)) {
    const f = M5257.fields.find((x) => x.somPath === k)!;
    if (f.uiType === "checkButton" && v === f.options?.[1]?.value) continue;
    assert.equal(hit!.values[k], v, k);
  }
  assert.equal(await identify(new TextEncoder().encode("%PDF-1.7 not a form"), models), null);
});

test("the desk's wording is copied verbatim from the three apps", () => {
  const desk = readFileSync("apps/review-desk/src/forms.ts", "utf8");
  for (const app of ["ircc-visa", "imm5645", "xfdl-demo"]) {
    const src = readFileSync(`apps/${app}/src/main.ts`, "utf8");
    const block = src.slice(src.indexOf("labels: {"), src.indexOf("},", src.indexOf("labels: {")));
    for (const m of block.matchAll(/^\s+(\w+): ("(?:[^"\\]|\\.)*"),?$/gm)) assert.ok(desk.includes(`${m[1]}: ${m[2]}`), `${app} ${m[1]}`);
  }
});

test("judge sample: the fictional answers with two deliberate mistakes fail exactly those two fields", () => {
  const src = readFileSync("apps/review-desk/src/forms.ts", "utf8");
  assert.match(src, /"form1\.Page1\.PersonalDetails\.Name\.FamilyName": "R2D2"/);
  assert.match(src, /"form1\.Page1\.PersonalDetails\.DOBMonth": "02"/);
  const judge = { ...VALUES, "form1.Page1.PersonalDetails.Name.FamilyName": "R2D2", "form1.Page1.PersonalDetails.DOBMonth": "02" };
  const r = buildReport(M5257, evaluate(M5257, judge, { now }));
  assert.deepEqual([...r.failedFields.keys()].sort(), ["form1.Page1.PersonalDetails.DOBDay", "form1.Page1.PersonalDetails.Name.FamilyName"]);
  assert.equal(r.errors, 2);
});

// ── The built product in headless Chrome ──────────────────────────────────────────────────
const skip = CHROME ? false : "no Chrome found: set CHROME_PATH to run the desk checks";
let page: Page;
let origin = "";
let close = () => {};
const seen: Record<string, any> = {};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const choose = async (file: string) => {
  const d = await page.send("DOM.getDocument", { depth: 0 });
  const n = await page.send("DOM.querySelector", { nodeId: d.result.root.nodeId, selector: "#desk-file" });
  await page.send("DOM.setFileInputFiles", { nodeId: n.result.nodeId, files: [resolve(file)] });
};
const until = async (js: string, ms = 30_000) => { for (let t = 0; t < ms; t += 250) { if (await page.eval<boolean>(js)) return; await sleep(250); } throw new Error(`timed out: ${js}`); };
const click = (sel: string) => page.eval(`document.querySelector(${JSON.stringify(sel)}).click()`);
const typeInFocused = (v: string) => page.eval(`(() => { const el = document.activeElement; el.value = ${JSON.stringify(v)}; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); return el.id; })()`);
const reviewState = `({ count: document.querySelector(".pw-count")?.textContent, summary: document.querySelector(".desk-summary-line")?.textContent,
  fails: document.querySelectorAll(".desk-line.fail").length,
  visibleLines: [...document.querySelectorAll(".desk-line")].filter((e) => e.checkVisibility()).length,
  openSections: document.querySelectorAll(".pw-section[open]").length, failSections: document.querySelectorAll(".pw-section.has-fail").length,
  openCites: [...document.querySelectorAll(".pw-cite")].filter((d) => d.open).length,
  keyed: new Set([...document.querySelectorAll(".desk-form [data-desk-key]")].map((e) => e.dataset.deskKey)).size,
  primary: document.querySelector("#primary")?.textContent, view: document.getElementById("desk").dataset.view })`;

before(async () => {
  if (skip) return;
  const out = mkdtempSync(join(tmpdir(), "desk-"));
  buildApp("apps/review-desk", { args: ["--outDir", out, "--emptyOutDir"] });
  seen.html = readFileSync(join(out, "index.html"), "utf8");
  seen.bundlesPdf = readdirSync(join(out, "assets")).some((f) => /JVBERi0/.test(readFileSync(join(out, "assets", f), "latin1")));
  const s = await serve({ "/please-wait/preview/": out });
  origin = s.origin;
  page = await openPage(1440, 900);
  close = () => { page.close(); s.server.close(); };
  const requests: string[] = [];
  page.on(({ method, params }) => { if (method === "Network.requestWillBeSent" && !/^(data|blob):/.test(params.request.url)) requests.push(params.request.url); });
  await page.send("Network.enable");
  const dl = mkdtempSync(join(tmpdir(), "desk-dl-"));
  await page.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dl });
  const home = `${origin}/please-wait/preview/`;

  // Start: the filling product, not a workspace.
  await page.send("Page.navigate", { url: home });
  await until(`!!document.querySelector("#judge")`);
  seen.start = await page.eval(`({ view: document.getElementById("desk").dataset.view, h1: document.querySelector("h1").textContent,
    primary: document.querySelectorAll("button.primary").length, start: document.querySelector("#start-fill").textContent, judge: document.querySelector("#judge").textContent,
    report: !!document.querySelector(".desk-summary-line"), form: !!document.querySelector(".desk-form") })`);

  // Judge path: one button, straight into the review.
  await click("#judge");
  await until(`!!document.querySelector(".pw-headline") && document.querySelectorAll(".desk-form [data-desk-key]").length > 0`);
  seen.judge = await page.eval(reviewState);
  seen.judge.banner = await page.eval(`!!document.querySelector(".pw-head .demo-banner")`);
  await page.eval(`document.querySelector(".pw-failbtn").click()`);
  await sleep(300);
  seen.shown = await page.eval(`!!document.querySelector(".desk-form .desk-flash[data-desk-key='1']")`);
  // Tapping the mark on the form opens the field to fix.
  await page.eval(`document.querySelector(".desk-form [data-desk-key='1']").click()`);
  await until(`document.getElementById("desk").dataset.view === "fill" && !!document.activeElement?.id`);
  seen.fix1 = await page.eval(`({ id: document.activeElement.id, issue: document.getElementById(document.activeElement.id + "-issue")?.textContent })`);
  await typeInFocused("SPIKETEST");
  await sleep(300);
  await click("#to-review");
  await until(`document.querySelector(".pw-count")?.textContent === "1"`);
  await click("#primary");
  await until(`document.getElementById("desk").dataset.view === "fill"`);
  seen.fix2 = await typeInFocused("28");
  await sleep(300);
  await click("#to-review");
  await until(`!!document.querySelector(".pw-headline.good")`);
  seen.clean = await page.eval(reviewState);
  await choose("fixtures/imm5257/imm5257e.pdf");
  await until(`document.querySelectorAll(".desk-page").length === 5 && !!document.getElementById("desk-ack")`);
  seen.withPdf = await page.eval(`({ primaryDisabled: document.querySelector("#primary").disabled,
    symbolsHidden: ["wordmark", "flag"].every((n) => [...document.querySelectorAll('.desk-form [xfaname="' + n + '"]')].every((e) => e.style.visibility === "hidden")),
    symbolsPresent: ["wordmark", "flag"].every((n) => document.querySelectorAll('.desk-form [xfaname="' + n + '"]').length > 0),
    buttons: document.querySelectorAll(".desk-form .xfaLayer button").length,
    buttonsDrawn: [...document.querySelectorAll(".desk-form .xfaLayer button")].filter((b) => b.checkVisibility({ visibilityProperty: true })).length,
    buttonNotes: [...document.querySelectorAll(".desk-blank")].filter((n) => /button: Adobe Reader only\. Not drawn here\./.test(n.textContent)).length,
    hatched: document.querySelectorAll(".desk-blank.quiet").length,
    hatchedSaid: [...document.querySelectorAll(".desk-pagelabel")].reduce((n, l) => n + Number((l.textContent.match(/· ([0-9]+) hatched answer box/) ?? [0, 0])[1]), 0),
    labels: [...document.querySelectorAll(".desk-pagelabel")].map((l) => l.textContent.slice(0, 11)),
    fullPages: [...document.querySelectorAll(".desk-page")].every((p) => p.scrollHeight <= p.clientHeight + 1) })`);
  await page.eval(`(() => { const a = document.getElementById("desk-ack"); a.checked = true; a.dispatchEvent(new Event("change")); })()`);
  await click("#primary");
  await until(`!!document.querySelector(".pw-headline.done")`);
  let file: string | undefined;
  for (let i = 0; i < 60 && !file; i++) { await sleep(250); file = readdirSync(dl).find((f) => f.endsWith(".pdf")); }
  seen.download = file ? new Uint8Array(readFileSync(join(dl, file))) : null;
  await until(`[...document.querySelectorAll(".desk-form .xfaLayer input, .desk-form .xfaLayer textarea")].some((i) => i.value === "SPIKETEST")`);
  seen.donePages = await page.eval(`(() => { const i = [...document.querySelectorAll(".desk-form .xfaLayer input, .desk-form .xfaLayer textarea")].find((x) => x.value === "SPIKETEST");
    return { visible: i.checkVisibility({ visibilityProperty: true }), px: i.getBoundingClientRect().height, fits: i.scrollWidth <= i.clientWidth + 1 }; })()`);
  seen.done = await page.eval(`({ primary: document.querySelector("#primary").textContent, checks: [...document.querySelectorAll(".desk-checklist li")].map((l) => l.textContent), stage: document.querySelector(".pw-stages .now").textContent })`);

  // A blank official form chosen on the start screen: the fill step, then its review.
  await page.send("Page.navigate", { url: home });
  await until(`!!document.querySelector("#judge")`);
  await choose("fixtures/imm5257/imm5257e.pdf");
  await until(`!!document.querySelector(".pw-fill .banner")`);
  seen.blankFill = await page.eval(`document.querySelector(".pw-fill .banner h1").textContent`);
  await click("#to-review");
  await until(`document.querySelectorAll(".desk-page").length === 5 && document.querySelectorAll(".desk-form [data-desk-key]").length > 0`);
  seen.blank = await page.eval(reviewState);

  // The XFDL demo from "Other revived forms": its file is built in.
  await page.send("Page.navigate", { url: home });
  await until(`!!document.querySelector(".pw-other")`);
  await page.eval(`[...document.querySelectorAll(".pw-other")].find((b) => b.textContent.startsWith("XFDL")).click()`);
  await until(`!!document.querySelector(".pw-fill .banner")`);
  await click("#to-review");
  await until(`!!document.querySelector(".desk-sheet") && !!document.querySelector(".desk-summary-line")`);
  seen.xfdl = await page.eval(`document.querySelector(".desk-summary-line").textContent`);
  seen.requests = requests;
  seen.errors = page.errors;
}, { timeout: 300_000 });
after(() => close());

test("desk: the filling product is the front door; strict CSP; no IRCC PDF bundled", { skip }, () => {
  assert.equal(seen.start.view, "start");
  assert.equal(seen.start.h1, "Fill the official form on your phone");
  assert.equal(seen.start.primary, 1, "one primary action");
  assert.equal(seen.start.judge, DEMO_BUTTON);
  assert.equal(seen.start.report, false, "no report before a form is loaded");
  assert.equal(seen.start.form, false);
  assert.match(seen.html, /connect-src 'none'/);
  assert.match(seen.html, /script-src 'self'/);
  assert.equal(seen.bundlesPdf, false);
});

test("desk: the judge button lands in the review with the two mistakes marked, and only they are open", { skip }, () => {
  assert.equal(seen.judge.view, "review");
  assert.equal(seen.judge.count, "2");
  assert.match(seen.judge.summary, /^573 rules taken from the form itself · 205 run · 368 not run · 2 failing$/);
  assert.equal(seen.judge.fails, 2);
  assert.equal(seen.judge.keyed, 2, "both fields carry their key on the form");
  assert.equal(seen.judge.visibleLines, 2, "of 573 rules, only the failures are visible");
  assert.equal(seen.judge.openSections, seen.judge.failSections);
  assert.equal(seen.judge.openCites, 0, "citations stay closed");
  assert.equal(seen.judge.primary, "Fix the first one");
  assert.equal(seen.judge.banner, true, "flagged as fictional");
});

test("desk: a failure goes to its field on the form; its mark opens the field to fix", { skip }, () => {
  assert.equal(seen.shown, true);
  assert.equal(seen.fix1.id, "f-form1-Page1-PersonalDetails-Name-FamilyName");
  assert.match(seen.fix1.issue, /letters, spaces, hyphens and apostrophes/);
  assert.equal(seen.fix2, "f-form1-Page1-PersonalDetails-DOBDay", "February 31 is reported on the day");
});

test("desk: fixed answers pass; with no original yet the one action is to add it", { skip }, () => {
  assert.equal(seen.clean.fails, 0);
  assert.match(seen.clean.summary, /· 0 failing$/);
  assert.equal(seen.clean.visibleLines, 0, "nothing open when nothing failed");
  assert.equal(seen.clean.openSections, 0);
  assert.equal(seen.clean.primary, "Add the blank IMM 5257 PDF");
  assert.equal(seen.withPdf.primaryDisabled, true, "write needs the acknowledgement");
});

test("desk: page furniture is left blank and said so; misplaced answers are hatched and counted; pages are whole", { skip }, () => {
  assert.ok(seen.withPdf.buttons >= 5, "the form's buttons exist in pdf.js's render");
  assert.equal(seen.withPdf.buttonsDrawn, 0, "no button is drawn");
  assert.ok(seen.withPdf.buttonNotes >= 5, "each blank button says why on the page");
  assert.equal(seen.withPdf.hatchedSaid, seen.withPdf.hatched, "every hatched box is counted on its page's label");
  assert.deepEqual(seen.withPdf.labels, [1, 2, 3, 4, 5].map((n) => `Page ${n} of 5`));
  assert.equal(seen.withPdf.fullPages, true, "no page is cut off");
});

test("desk: after the write-back the pages are drawn from the written file, with its values readable", { skip }, () => {
  assert.equal(seen.donePages.visible, true);
  assert.ok(seen.donePages.px >= 12, `value box ${seen.donePages.px}px high`);
  assert.equal(seen.donePages.fits, true, "the value is not clipped");
});

test("desk: Government of Canada symbols in the render are hidden", { skip }, () => {
  assert.equal(seen.withPdf.symbolsPresent, true, "the drawings exist in pdf.js's render");
  assert.equal(seen.withPdf.symbolsHidden, true);
});

test("desk: write-back keeps the original bytes and its signature range; the answers read back", { skip }, async () => {
  assert.ok(seen.download, "a file was downloaded after the click");
  const want: Record<string, string> = {};
  // The judge's answers after both fixes: family name retyped, day changed to 28 February.
  const fixed = { ...VALUES, "form1.Page1.PersonalDetails.DOBMonth": "02", "form1.Page1.PersonalDetails.DOBDay": "28" };
  for (const [k, v] of Object.entries(fixed)) want[M5257.fields.find((f) => f.somPath === k)!.dataPath] = v;
  const checks = await verifyFill(BLANK, seen.download, want);
  assert.deepEqual(checks.filter((c) => !c.ok), []);
  assert.ok(seen.done.checks.some((c: string) => /UR3 usage-rights signature covers only original bytes/.test(c)), seen.done.checks.join("\n"));
  assert.match(seen.done.primary, /^Download imm5257-filled-.*\.pdf$/);
  assert.equal(seen.done.stage, "Download");
});

test("desk: a blank form opens the fill step; its review keys every failing field on the pages", { skip }, () => {
  assert.equal(seen.blankFill, "Application details");
  assert.match(seen.blank.summary, /^573 rules taken from the form itself · 205 run · 368 not run · \d+ failing$/);
  assert.equal(Number(seen.blank.count), seen.blank.keyed, "the headline counts the keyed fields");
  assert.equal(seen.blank.visibleLines, seen.blank.fails);
  assert.equal(seen.blank.openCites, 0);
});

test("desk: the XFDL demo opens with no file; no request leaves the origin; no page errors", { skip }, () => {
  assert.match(seen.xfdl, /rules taken from the form itself/);
  assert.deepEqual(seen.requests.filter((u: string) => !u.startsWith(origin)), []);
  assert.deepEqual(seen.errors, []);
});
