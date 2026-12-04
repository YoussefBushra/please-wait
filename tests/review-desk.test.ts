// The review desk (apps/review-desk, branch review-desk): report counts from the real models,
// intake of blank and filled files, wording copied verbatim from the three apps, the judge
// sample, and the built product in headless Chrome: start → fill → review → write-back, with
// failures marked in the answers and keyed to the list, only failures open, IMM 5257 never drawn
// as IRCC's pages, and the written file keeping the original bytes.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, before, test } from "node:test";
import { evaluate } from "../core/rule-engine.ts";
import { parseModel, type InteractionModel } from "../core/schema.ts";
import { prepareXfa } from "../plugins/xfa/src/prepare.ts";
import { verifyFill } from "../plugins/xfa/src/verify.ts";
import { PdfDocument } from "../plugins/xfa/src/pdf/document.ts";
import { findPacket, packetText } from "../plugins/xfa/src/xfa.ts";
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
const reviewState = `(() => {
  const px = (sel) => parseFloat(getComputedStyle(document.querySelector(sel)).fontSize);
  const why = document.querySelector(".pw-why");
  return { count: document.querySelector(".pw-count")?.textContent,
    ran: document.querySelector(".pw-ran-n")?.textContent, qual: document.querySelector(".pw-qual")?.textContent,
    notRun: document.querySelector(".pw-notrun > p strong")?.textContent, whyOpen: why?.open, why: [...(why?.querySelectorAll("li") ?? [])].map((l) => l.textContent),
    countPx: px(".pw-count"), ranPx: px(".pw-ran-n"), notRunPx: px(".pw-notrun > p strong"),
    countColor: getComputedStyle(document.querySelector(".pw-count")).color,
    ground: getComputedStyle(document.getElementById("desk")).backgroundColor,
    paper: getComputedStyle(document.querySelector(".pw-sheet")).backgroundColor,
    fails: document.querySelectorAll(".pw-needlist .desk-line.fail").length,
    listKeys: [...document.querySelectorAll(".pw-needlist .desk-key")].map((k) => k.textContent),
    listNames: [...document.querySelectorAll(".pw-needlist .pw-needname")].map((k) => k.textContent),
    listMsgs: [...document.querySelectorAll(".pw-needlist .pw-needmsg")].map((k) => k.textContent),
    goTo: document.querySelectorAll(".pw-needlist .pw-go").length,
    visibleLines: [...document.querySelectorAll(".desk-line")].filter((e) => e.checkVisibility()).length,
    openSections: document.querySelectorAll(".pw-section[open]").length,
    openCites: [...document.querySelectorAll(".pw-cite")].filter((d) => d.open).length,
    heroTitle: document.querySelector(".pw-sheet-head h2")?.textContent, heroStep: document.querySelector(".pw-sheet-head p")?.textContent,
    heroKeys: [...document.querySelectorAll(".pw-hero [data-desk-key]")].map((e) => e.dataset.deskKey),
    heroMsgs: [...document.querySelectorAll(".pw-hero .pw-cardmsg")].map((e) => e.textContent),
    heroLabels: [...document.querySelectorAll(".pw-hero .desk-sheet-row.need .desk-sheet-label")].map((e) => e.textContent),
    quiet: [...document.querySelectorAll(".pw-hero .desk-sheet-row.quiet")].map((r) => ({ label: r.querySelector(".desk-sheet-label").textContent, value: r.querySelector(".desk-sheet-value").textContent,
      color: getComputedStyle(r.querySelector(".desk-sheet-value")).color, border: getComputedStyle(r).borderTopColor, labelPx: parseFloat(getComputedStyle(r.querySelector(".desk-sheet-label")).fontSize),
      keyed: r.hasAttribute("data-desk-key") })),
    filledLabelPx: parseFloat(getComputedStyle(document.querySelector(".pw-hero .desk-sheet-row:not(.quiet) .desk-sheet-label") ?? document.body).fontSize),
    heroInputs: document.querySelectorAll(".pw-hero input, .pw-hero select, .pw-hero textarea").length,
    primary: document.querySelector("#primary")?.textContent, primaryDisabled: document.querySelector("#primary")?.disabled,
    dlWhy: document.getElementById("dl-why")?.textContent,
    banner: !!document.querySelector(".pw-counts .demo-banner"),
    view: document.getElementById("desk").dataset.view };
})()`;

before(async () => {
  if (skip) return;
  const out = mkdtempSync(join(tmpdir(), "desk-"));
  buildApp("apps/review-desk", { args: ["--outDir", out, "--emptyOutDir"] });
  seen.html = readFileSync(join(out, "index.html"), "utf8");
  seen.bundlesPdf = readdirSync(join(out, "assets")).some((f) => /JVBERi0/.test(readFileSync(join(out, "assets", f), "latin1")));
  const s = await serve({ "/please-wait/": out });
  origin = s.origin;
  page = await openPage(1440, 900);
  close = () => { page.close(); s.server.close(); };
  const requests: string[] = [];
  page.on(({ method, params }) => { if (method === "Network.requestWillBeSent" && !/^(data|blob):/.test(params.request.url)) requests.push(params.request.url); });
  await page.send("Network.enable");
  const dl = mkdtempSync(join(tmpdir(), "desk-dl-"));
  await page.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dl });
  const home = `${origin}/please-wait/`;

  // Start: the filling product, not a workspace.
  await page.send("Page.navigate", { url: home });
  await until(`!!document.querySelector("#judge")`);
  seen.start = await page.eval(`({ view: document.getElementById("desk").dataset.view, h1: document.querySelector("h1").textContent,
    primary: document.querySelectorAll("button.primary").length, start: document.querySelector("#start-fill").textContent, judge: document.querySelector("#judge").textContent,
    report: !!document.querySelector(".pw-counts"), form: !!document.querySelector(".pw-hero") })`);

  // Judge path: one button, straight into the review.
  await click("#judge");
  await until(`!!document.querySelector(".pw-count") && !!document.querySelector(".pw-hero [data-desk-key]")`);
  seen.judge = await page.eval(reviewState);
  // The numbered answer on the form opens the field to fix.
  await page.eval(`document.querySelector(".pw-hero [data-desk-key='1']").click()`);
  await until(`document.getElementById("desk").dataset.view === "fill" && !!document.activeElement?.id`);
  seen.fix1 = await page.eval(`({ id: document.activeElement.id, issue: document.getElementById(document.activeElement.id + "-issue")?.textContent })`);
  await typeInFocused("SPIKETEST");
  await sleep(300);
  await click("#to-review");
  await until(`document.querySelector(".pw-count")?.textContent === "1"`);
  seen.oneLeft = await page.eval(reviewState);
  // Going to the day field and back without fixing it: the hero is now its section, badged by field name.
  await click(".pw-needlist .pw-go");
  await until(`document.getElementById("desk").dataset.view === "fill"`);
  await click("#to-review");
  await until(`!!document.querySelector(".pw-hero .desk-sheet-row.need")`);
  seen.dobHero = await page.eval(`[...document.querySelectorAll(".pw-hero .desk-sheet-row.need .desk-sheet-label")].map((e) => e.textContent)`);
  // "Go to field" in the list opens the other one.
  await click(".pw-needlist .pw-go");
  await until(`document.getElementById("desk").dataset.view === "fill"`);
  seen.fix2 = await typeInFocused("28");
  await sleep(300);
  await click("#to-review");
  await until(`document.querySelector(".pw-count")?.textContent === "0"`);
  seen.clean = await page.eval(reviewState);
  await choose("fixtures/imm5257/imm5257e.pdf");
  await until(`!!document.getElementById("desk-ack")`);
  seen.withPdf = await page.eval(`({ primaryDisabled: document.querySelector("#primary").disabled,
    ackNative: getComputedStyle(document.getElementById("desk-ack")).appearance,
    pages: document.querySelectorAll(".desk-page, .xfaLayer").length, sheet: !!document.querySelector(".pw-sheet"),
    pageCopy: /IRCC's pages|original pages|drawn in this tab/.test(document.body.textContent) })`);
  await page.eval(`(() => { const a = document.getElementById("desk-ack"); a.checked = true; a.dispatchEvent(new Event("change")); })()`);
  await click("#primary");
  await until(`!!document.querySelector("a#primary")`);
  let file: string | undefined;
  for (let i = 0; i < 60 && !file; i++) { await sleep(250); file = readdirSync(dl).find((f) => f.endsWith(".pdf")); }
  seen.download = file ? new Uint8Array(readFileSync(join(dl, file))) : null;
  const ddRow = `[...document.querySelectorAll(".pw-hero .desk-sheet-row")].find((r) => r.querySelector(".desk-sheet-label").textContent === "DD")`;
  await until(`${ddRow}?.querySelector(".desk-sheet-value").textContent === "28"`);
  seen.doneHero = await page.eval(`({ value: ${ddRow}.querySelector(".desk-sheet-value").textContent, note: document.querySelector(".pw-herofoot").textContent, title: document.querySelector(".pw-sheet-head h2").textContent })`);
  seen.done = await page.eval(`({ primary: document.querySelector("#primary").textContent, checks: [...document.querySelectorAll(".desk-checklist li")].map((l) => l.textContent), stage: document.querySelector(".pw-stages .now").textContent })`);

  // A blank official form chosen on the start screen: the fill step, then its review.
  await page.send("Page.navigate", { url: home });
  await until(`!!document.querySelector("#judge")`);
  await choose("fixtures/imm5257/imm5257e.pdf");
  await until(`!!document.querySelector(".pw-fill .banner")`);
  seen.blankFill = await page.eval(`document.querySelector(".pw-fill .banner h1").textContent`);
  await click("#to-review");
  await until(`!!document.querySelector(".pw-hero [data-desk-key]")`);
  seen.blank = await page.eval(reviewState);

  // IMM 5645: the same review, its current section as the paper sheet; no pages drawn.
  await page.send("Page.navigate", { url: home });
  await until(`!!document.querySelector("#judge")`);
  await choose("fixtures/imm5645/imm5645e.pdf");
  await until(`!!document.querySelector(".pw-fill .banner")`);
  await click("#to-review");
  await until(`!!document.querySelector(".pw-sheet") && !!document.querySelector(".pw-qual")`);
  seen.p5645 = await page.eval(reviewState);
  seen.p5645.pages = await page.eval(`document.querySelectorAll(".desk-page, .xfaLayer, canvas").length`);

  // The XFDL demo from "Other revived forms": its file is built in.
  await page.send("Page.navigate", { url: home });
  await until(`!!document.querySelector(".pw-other")`);
  await page.eval(`[...document.querySelectorAll(".pw-other")].find((b) => b.textContent.startsWith("XFDL")).click()`);
  await until(`!!document.querySelector(".pw-fill .banner")`);
  await click("#to-review");
  await until(`!!document.querySelector(".pw-sheet") && !!document.querySelector(".pw-qual")`);
  seen.xfdl = await page.eval(reviewState);
  seen.requests = requests;
  seen.errors = page.errors;

  // Phone: the sticky count never covers a heading.
  const phone = await openPage(390, 844);
  const closeDesk = close;
  close = () => { phone.close(); closeDesk(); };
  await phone.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await phone.send("Page.navigate", { url: home });
  for (let t = 0; t < 120 && !(await phone.eval<boolean>(`!!document.querySelector("#judge")`)); t++) await sleep(250);
  await phone.eval(`document.querySelector("#judge").click()`);
  for (let t = 0; t < 120 && !(await phone.eval<boolean>(`!!document.querySelector(".pw-sheet-head h2")`)); t++) await sleep(250);
  const pillAt = async (headTop: number) => {
    await phone.eval(`scrollTo(0, document.querySelector(".pw-sheet-head h2").getBoundingClientRect().top + scrollY - ${headTop})`);
    await sleep(400);
    return phone.eval(`(() => { const p = document.querySelector(".pw-pill"), b = p.firstElementChild.getBoundingClientRect(), h = document.querySelector(".pw-sheet-head h2").getBoundingClientRect();
      return { on: p.classList.contains("on"), opacity: getComputedStyle(p).opacity, overlap: b.bottom > h.top && b.top < h.bottom, text: p.textContent }; })()`);
  };
  seen.pillOverHeading = await pillAt(62);
  seen.pillClear = await pillAt(160);
  seen.phoneErrors = phone.errors;
}, { timeout: 300_000 });
after(() => close());

const UNTRANSLATED = M5257.rules.filter((r) => r.status === "unsupported").length;
const UNREVIEWED = M5257.rules.filter((r) => r.status === "needs-review").length;

test("desk: the filling product is the front door; strict CSP; no IRCC PDF bundled", { skip }, () => {
  assert.equal(seen.start.view, "start");
  assert.equal(seen.start.h1, "Fill the official form on your phone");
  assert.equal(seen.start.primary, 1, "one primary action");
  assert.equal(seen.start.judge, DEMO_BUTTON);
  assert.equal(seen.start.report, false, "no review before a form is loaded");
  assert.equal(seen.start.form, false);
  assert.match(seen.html, /connect-src 'none'/);
  assert.match(seen.html, /script-src 'self'/);
  assert.equal(seen.bundlesPdf, false);
});

test("desk review: the count is a hierarchy from the live report: N need you, 205 ran of 573, 368 not run", { skip }, () => {
  const j = seen.judge;
  assert.equal(j.view, "review");
  assert.equal(j.count, "2");
  assert.equal(j.ran, "205");
  assert.equal(j.qual, "of the 573 rules taken from the form");
  assert.equal(j.notRun, "368");
  assert.ok(j.countPx >= 5 * j.ranPx, `the count (${j.countPx}px) is about six times the 205 (${j.ranPx}px)`);
  assert.ok(j.notRunPx < j.ranPx, "the 368 is smaller again");
  assert.equal(j.countColor, "rgb(240, 164, 58)", "the count is the amber");
  assert.equal(j.ground, "rgb(18, 20, 28)");
  assert.equal(j.whyOpen, false, "why they are not run: collapsed");
  assert.deepEqual(j.why, [`${UNTRANSLATED} · The official form checks this; this app does not. Adobe Reader runs it when you press Validate.`,
    `${UNREVIEWED} · Translated from the official form, but not yet reviewed by a person, so it is not run here.`]);
  assert.equal(UNTRANSLATED + UNREVIEWED, 368);
  assert.equal(j.banner, true, "flagged as fictional");
});

test("desk review: the hero is the current section only, on paper, with its failing field numbered like the list", { skip }, () => {
  const j = seen.judge;
  assert.equal(j.heroTitle, "Name and other names");
  assert.match(j.heroStep, /^Section \d+ of 20$/);
  assert.equal(j.paper, "rgb(251, 249, 244)");
  assert.deepEqual(j.heroKeys, ["1"], "the second answer is in the list, not on the page");
  assert.deepEqual(j.heroMsgs, ["Use letters, spaces, hyphens and apostrophes only"]);
  assert.equal(j.heroInputs, 0, "not interactive: no form controls");
});

test("desk review: the numbered list has every answer that needs you, with the form's own messages; only it is open", { skip }, () => {
  const j = seen.judge;
  assert.deepEqual(j.listKeys, ["1", "2"]);
  assert.deepEqual(j.listNames, ["Family name (as shown on your passport or travel document)", "Date of birth"], "each row names the field, not a part of it");
  assert.deepEqual(j.listMsgs, ["Use letters, spaces, hyphens and apostrophes only", "There is no such day in that month"]);
  assert.equal(j.goTo, 2);
  assert.equal(j.visibleLines, 2, "of 573 rules, only the two that need you are visible");
  assert.equal(j.openSections, 0);
  assert.equal(j.openCites, 0, "citations stay closed");
});

test("desk review: blank answers on the sheet are the form's real fields, quiet, never amber", { skip }, () => {
  // AliasFamilyName and AliasGivenName (question 2 B): the fictional fill answers 2 A "No", and the
  // form's own rule switches them off, so they are shown as not asked.
  assert.deepEqual(seen.judge.quiet.map((q: any) => [q.label, q.value]), [["Family name", "Not asked with your current answers"], ["Given name(s)", "Not asked with your current answers"]]);
  for (const q of seen.judge.quiet) {
    assert.notEqual(q.color, "rgb(240, 164, 58)");
    assert.notEqual(q.border, "rgb(240, 164, 58)");
    assert.equal(q.keyed, false);
    assert.ok(q.labelPx < seen.judge.filledLabelPx, "smaller than an answered field");
  }
});

test("field names: every name the review gives a part-caption field is the form's own words, and none is missing", async () => {
  const src = readFileSync("apps/review-desk/src/forms.ts", "utf8");
  const names = Object.fromEntries([...src.slice(src.indexOf("fieldNames: {"), src.indexOf("},", src.indexOf("fieldNames: {"))).matchAll(/"([^"]+)": "([^"]+)"/g)].map((m) => [m[1], m[2]]));
  const doc = await PdfDocument.load(BLANK);
  const template = (await packetText(doc, await findPacket(doc, "template"))).replace(/\s+/g, " ").toLowerCase();
  for (const [som, name] of Object.entries(names)) {
    assert.ok(M5257.fields.some((f) => f.somPath === som), `${som} is a field`);
    for (const piece of name.split(": ")) assert.ok(template.includes(piece.toLowerCase()), `${som}: "${piece}" is not in the template`);
  }
  const runs = new Set(M5257.rules.filter((r) => r.status === "supported").map((r) => r.somPath));
  const part = (c: string | undefined) => /^(YYYY|MM|DD|From|To|Date)?$/.test((c ?? "").trim());
  const missing = M5257.fields.filter((f) => f.role === "input" && runs.has(f.somPath) && part(f.caption) && !names[f.somPath]).map((f) => f.somPath);
  assert.deepEqual(missing, [], "a field that can be listed must not be named by a part of its date");
});

test("desk review: the sheet's badge names the field too, with the part beside it", { skip }, () => {
  assert.deepEqual(seen.oneLeft.heroLabels, [], "the hero stays on the section just fixed");
  assert.deepEqual(seen.dobHero, ["Date of birth · DD"]);
});

test("desk review: the download is disabled with its reason until the count is zero", { skip }, () => {
  assert.equal(seen.judge.primary, "Write into the PDF and download");
  assert.equal(seen.judge.primaryDisabled, true);
  assert.equal(seen.judge.dlWhy, "Fix 2 answers to enable the download");
  assert.equal(seen.oneLeft.dlWhy, "Fix 1 answer to enable the download");
  assert.equal(seen.oneLeft.primaryDisabled, true);
  assert.equal(seen.clean.dlWhy, undefined, "no reason once nothing needs you");
});

test("desk review, phone: the sticky count steps aside instead of covering the section title", { skip }, () => {
  assert.equal(seen.pillOverHeading.on, true, "scrolled past the big count");
  assert.equal(seen.pillOverHeading.overlap, true, "the heading is under the pill's band here");
  assert.equal(seen.pillOverHeading.opacity, "0", "so the pill is not drawn over it");
  assert.equal(seen.pillClear.on, true);
  assert.equal(seen.pillClear.overlap, false);
  assert.equal(seen.pillClear.opacity, "1", "with the heading clear, the pill holds its place");
  assert.equal(seen.pillClear.text, "2 need you");
  assert.deepEqual(seen.phoneErrors, []);
});

test("desk: the numbered answer opens its field; Go to field opens the other", { skip }, () => {
  assert.equal(seen.fix1.id, "f-form1-Page1-PersonalDetails-Name-FamilyName");
  assert.match(seen.fix1.issue, /letters, spaces, hyphens and apostrophes/);
  assert.deepEqual(seen.oneLeft.listKeys, ["1"]);
  assert.deepEqual(seen.oneLeft.heroKeys, [], "the hero stays on the section just fixed");
  assert.equal(seen.fix2, "f-form1-Page1-PersonalDetails-DOBDay", "February 31 is reported on the day");
});

test("desk: fixed answers pass; with no original yet the one action is to add it", { skip }, () => {
  assert.equal(seen.clean.fails, 0);
  assert.equal(seen.clean.count, "0");
  assert.equal(seen.clean.visibleLines, 0, "nothing open when nothing failed");
  assert.equal(seen.clean.openSections, 0);
  assert.equal(seen.clean.primary, "Add the blank IMM 5257 PDF");
  assert.equal(seen.withPdf.primaryDisabled, true, "write needs the acknowledgement");
  assert.equal(seen.withPdf.ackNative, "none", "no browser-default checkbox in the review");
});

test("desk: IMM 5257 is never drawn as IRCC's pages, even with the original added, and no copy promises it", { skip }, () => {
  assert.equal(seen.withPdf.pages, 0);
  assert.equal(seen.withPdf.sheet, true, "the answers in the form's own sections");
  assert.equal(seen.withPdf.pageCopy, false);
});

test("desk: after the write-back the hero shows the answers read back from the written file", { skip }, () => {
  assert.equal(seen.doneHero.title, "Sex, date and place of birth");
  assert.equal(seen.doneHero.value, "28");
  assert.match(seen.doneHero.note, /read back from the PDF you downloaded/);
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

test("desk: a blank form opens the fill step; its review numbers every failing field, the hero shows the first", { skip }, () => {
  const b = seen.blank;
  assert.equal(seen.blankFill, "Application details");
  const report = buildReport(M5257, evaluate(M5257, {}, { now: new Date() }));
  assert.equal(b.count, String(report.failedFields.size), "the count is the live one");
  assert.equal(b.listKeys.length, report.failedFields.size);
  assert.deepEqual(b.listKeys, b.listKeys.map((_: string, i: number) => String(i + 1)));
  assert.ok(b.heroKeys.length > 0 && b.heroKeys.every((k: string) => b.listKeys.includes(k)), "the hero's numerals are the list's");
  assert.equal(b.heroKeys[0], "1");
  assert.equal(b.visibleLines, b.fails);
  assert.equal(b.openCites, 0);
  assert.equal(b.dlWhy, `Fix ${report.failedFields.size} answers to enable the download`);
});

test("desk: IMM 5645 gets the same review: the paper-sheet section from its own captions, no pdf.js pages", { skip }, () => {
  const m = seen.p5645;
  const report = buildReport(M5645, evaluate(M5645, {}, { now: new Date() }));
  assert.equal(m.pages, 0, "no pages drawn in the review");
  assert.equal(m.paper, "rgb(251, 249, 244)");
  assert.equal(m.heroTitle, M5645.sections[0].title);
  assert.equal(m.count, String(report.failedFields.size), "the live count (a blank IMM 5645 fails none of its rules)");
  assert.equal(m.ran, String(report.run));
  assert.equal(m.qual, `of the ${report.total} rules taken from the form`);
  assert.equal(m.notRun, "0");
  assert.deepEqual(m.why, [], "no reasons line when nothing is not run");
});

test("desk: the XFDL demo opens with no file; no request leaves the origin; no page errors", { skip }, () => {
  assert.match(seen.xfdl.qual, /^of the \d+ rules taken from the form$/);
  assert.deepEqual(seen.requests.filter((u: string) => !u.startsWith(origin)), []);
  assert.deepEqual(seen.errors, []);
});
