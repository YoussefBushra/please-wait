// The review desk (apps/review-desk, branch review-desk): report counts from the real models,
// intake of blank and filled files, wording copied verbatim from the three apps, and the built
// desk in headless Chrome (marks on the form match the report, Government of Canada symbols are
// hidden, the write-back keeps the original bytes and the answers read back).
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

// ── The built desk in headless Chrome ─────────────────────────────────────────────────────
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

before(async () => {
  if (skip) return;
  const out = mkdtempSync(join(tmpdir(), "desk-"));
  buildApp("apps/review-desk", { args: ["--outDir", out, "--emptyOutDir"] });
  seen.html = readFileSync(join(out, "index.html"), "utf8");
  seen.bundlesPdf = readdirSync(join(out, "assets")).some((f) => /JVBERi0/.test(readFileSync(join(out, "assets", f), "latin1")));
  const s = await serve({ "/desk/": out });
  origin = s.origin;
  page = await openPage(1600, 1000);
  close = () => { page.close(); s.server.close(); };
  const requests: string[] = [];
  page.on(({ method, params }) => { if (method === "Network.requestWillBeSent" && !/^(data|blob):/.test(params.request.url)) requests.push(params.request.url); });
  await page.send("Network.enable");
  const dl = mkdtempSync(join(tmpdir(), "desk-dl-"));
  await page.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dl });
  await page.send("Page.navigate", { url: `${origin}/desk/` });
  await until(`!!document.querySelector("#desk-file")`);
  seen.landing = await page.eval(`document.querySelector(".desk-top h1")?.textContent`);
  await choose("fixtures/imm5257/imm5257e.pdf");
  await until(`document.querySelectorAll(".desk-page").length === 5 && !!document.querySelector(".desk-summary-line")`);
  await sleep(500);
  seen.blank = await page.eval(`({ summary: document.querySelector(".desk-summary-line").textContent,
    fails: document.querySelectorAll(".desk-line.fail").length,
    marked: document.querySelectorAll(".desk-form .desk-fail, .desk-form .desk-warn").length,
    keyed: new Set([...document.querySelectorAll(".desk-form [data-desk-key]")].map((e) => e.dataset.deskKey)).size,
    symbolsHidden: ["wordmark", "flag"].every((n) => [...document.querySelectorAll('.desk-form [xfaname="' + n + '"]')].every((e) => e.style.visibility === "hidden")),
    symbolsPresent: ["wordmark", "flag"].every((n) => document.querySelectorAll('.desk-form [xfaname="' + n + '"]').length > 0),
    phone: document.querySelector(".desk-phone-screen h1")?.textContent,
    writeDisabled: [...document.querySelectorAll(".desk-action button")].pop().disabled })`);
  await page.eval(`[...document.querySelectorAll("button")].find((b) => b.textContent.startsWith("Fill with fictional answers")).click()`);
  await sleep(800);
  seen.demo = await page.eval(`({ summary: document.querySelector(".desk-summary-line").textContent, marked: document.querySelectorAll(".desk-form .desk-fail").length, banner: !!document.querySelector(".desk-phone-screen .demo-banner") })`);
  await page.eval(`(() => { const a = document.getElementById("desk-ack"); a.checked = true; a.dispatchEvent(new Event("change")); })()`);
  await sleep(200);
  await page.eval(`[...document.querySelectorAll(".desk-action button")].pop().click()`);
  let file: string | undefined;
  for (let i = 0; i < 60 && !file; i++) { await sleep(250); file = readdirSync(dl).find((f) => f.endsWith(".pdf")); }
  seen.download = file ? new Uint8Array(readFileSync(join(dl, file))) : null;
  seen.checks = await page.eval(`[...document.querySelectorAll(".desk-checklist li")].map((l) => l.textContent)`);
  await page.send("Page.navigate", { url: `${origin}/desk/` });
  await until(`!!document.querySelector(".desk-picks button")`);
  await page.eval(`[...document.querySelectorAll(".desk-picks button")].find((b) => b.textContent === "Open").click()`);
  await until(`!!document.querySelector(".desk-sheet") && !!document.querySelector(".desk-summary-line")`);
  seen.xfdl = await page.eval(`document.querySelector(".desk-summary-line").textContent`);
  seen.requests = requests;
  seen.errors = page.errors;
}, { timeout: 300_000 });
after(() => close());

test("desk: workspace is the landing surface; strict CSP; no IRCC PDF bundled", { skip }, () => {
  assert.equal(seen.landing, "Review desk");
  assert.match(seen.html, /connect-src 'none'/);
  assert.match(seen.html, /script-src 'self'/);
  assert.equal(seen.bundlesPdf, false);
});

test("desk: blank IMM 5257 rendered with every failing field marked on the form and keyed to the report", { skip }, () => {
  assert.match(seen.blank.summary, /^573 rules taken from the form itself · 205 run · 368 not run · \d+ failing$/);
  assert.ok(seen.blank.fails > 0);
  assert.equal(seen.blank.keyed, seen.blank.fails, "one key per failing field");
  assert.ok(seen.blank.marked >= seen.blank.fails);
  assert.equal(seen.blank.phone, "Application details", "the mobile form is shown beside it");
  assert.equal(seen.blank.writeDisabled, true, "no write-back while rules fail");
});

test("desk: Government of Canada symbols in the render are hidden", { skip }, () => {
  assert.equal(seen.blank.symbolsPresent, true, "the drawings exist in pdf.js's render");
  assert.equal(seen.blank.symbolsHidden, true);
});

test("desk: fictional answers clear the failures and are flagged as fictional", { skip }, () => {
  assert.match(seen.demo.summary, /· 0 failing$/);
  assert.equal(seen.demo.marked, 0);
  assert.equal(seen.demo.banner, true);
});

test("desk: write-back keeps the original bytes and its signature range; the answers read back", { skip }, async () => {
  assert.ok(seen.download, "a file was downloaded after the click");
  const want: Record<string, string> = {};
  for (const [k, v] of Object.entries(VALUES)) want[M5257.fields.find((f) => f.somPath === k)!.dataPath] = v;
  const checks = await verifyFill(BLANK, seen.download, want);
  assert.deepEqual(checks.filter((c) => !c.ok), []);
  assert.ok(seen.checks.some((c: string) => /UR3 usage-rights signature covers only original bytes/.test(c)), seen.checks.join("\n"));
});

test("desk: the XFDL demo opens with no file; no request leaves the origin; no page errors", { skip }, () => {
  assert.match(seen.xfdl, /rules taken from the form itself/);
  assert.deepEqual(seen.requests.filter((u: string) => !u.startsWith(origin)), []);
  assert.deepEqual(seen.errors, []);
});
