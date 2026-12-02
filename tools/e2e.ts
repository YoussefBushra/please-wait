// Mobile end-to-end run of the hosted site (npm run e2e). Phone viewport 390×844, mobile mode,
// touch emulation, taps sent as touch events. Steps:
//   1. build the Pages site with a TEMPORARILY signed IMM 5257 → IMM 5645 pairs file, then put the
//      committed (unsigned) IMM 5645 model back and check git shows no change
//   2. IMM 5257: entrance, choose the blank official form, fill all pages with the fixed fictional
//      persona (fixtures/imm5257/synthetic_page{1,2,3}.json), review, download
//   3. IMM 5645: choose the downloaded IMM 5257 to copy shared answers, choose the blank form,
//      check the copied answers, fill the rest with fictional answers, review, download
//   4. read the answers back from both downloaded PDFs (verifyFill) and check the copied ones
// Each screen: screenshot, tap targets under 44×44 CSS px, horizontal overflow; the whole run:
// console errors, page exceptions, any request to another origin or made after the app started.
// Output: out/e2e/ (gitignored): shots/, downloads/, report.md, report.json.
// Usage: node tools/e2e.ts [--url https://<user>.github.io/<repo>/]
//   With --url the deployed site is used as is; its IMM 5645 has no signed pairs, so step 3's
//   copy is reported as not available rather than faked.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { applyPrefill, compileShared, type SharedFile } from "../core/prefill.ts";
import { parseModel, type InteractionModel } from "../core/schema.ts";
import { readAnswers } from "../plugins/xfa/src/read-answers.ts";
import { verifyFill } from "../plugins/xfa/src/verify.ts";
import { CHROME, openPage, serve, type Page } from "./chrome.ts";

const { values: args } = parseArgs({ options: { url: { type: "string" } } });
const OUT = resolve("out/e2e");
const SHOTS = join(OUT, "shots");
const DL = join(OUT, "downloads");
const M5257 = "fixtures/imm5257/interaction_model.json";
const M5645 = "fixtures/imm5645/interaction_model.json";
const SHARED = "plugins/xfa/shared/imm5257-to-imm5645.json";
const json = (p: string) => JSON.parse(readFileSync(p, "utf8"));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fieldId = (somPath: string) => "f-" + somPath.replace(/[^A-Za-z0-9]+/g, "-");

interface Step { n: number; name: string; ok: boolean | null; detail: string; shot?: string }
const steps: Step[] = [];
const screens: { shot: string; small: string[]; overflow: number }[] = [];
const consoleErrors: string[] = [];
const requests: { url: string; afterStart: boolean }[] = [];
let shotN = 0;
let appStarted = false;
const step = (name: string, ok: boolean | null, detail: string, shot?: string) => {
  steps.push({ n: steps.length + 1, name, ok, detail, shot });
  console.log(`${ok === null ? "SKIP" : ok ? "PASS" : "FAIL"}  ${name}: ${detail}`);
};

rmSync(OUT, { recursive: true, force: true });
for (const d of [SHOTS, DL]) mkdirSync(d, { recursive: true });
if (!CHROME) { console.error("no Chrome found: set CHROME_PATH"); process.exit(2); }

// The fixed fictional persona (clearly invented: family name SPIKETEST, given name AMUNET).
const P5257: Record<string, string> = { ...json("fixtures/imm5257/synthetic_page1.json"), ...json("fixtures/imm5257/synthetic_page2.json"), ...json("fixtures/imm5257/synthetic_page3.json") };
const P5645_ALL: Record<string, string> = json("fixtures/imm5645/synthetic_values.json");

// ── 1. Site build with a temporarily signed pairs file ────────────────────────────────────────
let base: string;
let close = () => {};
let prefillBuilt = false;
if (args.url) {
  base = args.url.endsWith("/") ? args.url : args.url + "/";
  step("site", true, `deployed site ${base} (not rebuilt)`);
} else {
  const saved = readFileSync(M5645);
  const tmp = mkdtempSync(join(tmpdir(), "e2e-"));
  try {
    const signed = { ...json(SHARED), reviewed: { by: "e2e-temporary-signature", at: "2026-12-02" } };
    writeFileSync(join(tmp, "signed.json"), JSON.stringify(signed));
    execFileSync("node", ["plugins/xfa/cli/map.ts", "fixtures/imm5645/imm5645e.pdf", M5645, "--form-name", "IMM 5645 E", "--version", "01-01-2021",
      "--scope", "IMM_5645.page1", "--reviewed", "none", "--steps", "plugins/xfa/forms/imm5645/steps.json", "--shared", join(tmp, "signed.json"),
      "--now", "2026-12-01T00:00:00.000Z"], { stdio: "pipe" });
    prefillBuilt = (json(M5645) as InteractionModel).prefill?.length === 1;
    execFileSync("node", ["tools/build-pages.ts", join(OUT, "site")], { stdio: "pipe" });
  } finally {
    writeFileSync(M5645, saved);
  }
  const dirty = execFileSync("git", ["status", "--porcelain", "--", M5645, SHARED], { encoding: "utf8" }).trim();
  step("site", prefillBuilt && dirty === "", `built out/e2e/site with a temporarily signed pairs file (prefill in the IMM 5645 bundle: ${prefillBuilt}); committed IMM 5645 model and pairs file restored, git status clean: ${dirty === "" ? "yes" : dirty}`);
  const s = await serve({ "/please-wait/": join(OUT, "site") });
  base = `${s.origin}/please-wait/`;
  close = () => s.server.close();
}
const origin = new URL(base).origin;

// ── Browser: phone viewport, mobile, touch ──────────────────────────────────────────────────
const page: Page = await openPage(390, 844);
await page.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
await page.send("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36" });
await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
await page.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: DL });
await page.send("Network.enable");
await page.send("Log.enable");
page.on(({ method, params }) => {
  if (method === "Runtime.consoleAPICalled" && (params.type === "error" || params.type === "warning")) consoleErrors.push(`console.${params.type}: ${params.args.map((a: any) => a.value ?? a.description).join(" ")}`);
  if (method === "Runtime.exceptionThrown") consoleErrors.push(`exception: ${params.exceptionDetails.exception?.description ?? params.exceptionDetails.text}`);
  if (method === "Log.entryAdded" && params.entry.level === "error") consoleErrors.push(`log: ${params.entry.text} ${params.entry.url ?? ""}`);
  if (method === "Network.requestWillBeSent" && !params.request.url.startsWith("data:") && !params.request.url.startsWith("blob:")) requests.push({ url: params.request.url, afterStart: appStarted });
});

const evalJs = <T>(x: string) => page.eval<T>(x);
async function tap(selector: string): Promise<boolean> {
  const pt = await evalJs<{ x: number; y: number } | null>(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!pt) return false;
  await page.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: pt.x, y: pt.y }] });
  await page.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(120);
  return true;
}
const tapText = async (text: string) => {
  const id = await evalJs<string | null>(`(() => { const b = [...document.querySelectorAll("button, label.button")].find((b) => b.textContent.trim() === ${JSON.stringify(text)} && !b.disabled); if (!b) return null; b.dataset.e2e = String(Math.random()).slice(2); return b.dataset.e2e; })()`);
  return id ? tap(`[data-e2e="${id}"]`) : false;
};
async function setFile(selector: string, file: string): Promise<void> {
  const doc = await page.send("DOM.getDocument", { depth: 0 });
  const node = await page.send("DOM.querySelector", { nodeId: doc.result.root.nodeId, selector });
  await page.send("DOM.setFileInputFiles", { nodeId: node.result.nodeId, files: [resolve(file)] });
  await sleep(2500);
}
async function screen(name: string): Promise<string> {
  await sleep(200);
  const m = await evalJs<{ small: string[]; overflow: number }>(`(() => {
    const vis = (e) => e.checkVisibility({ visibilityProperty: true }) && e.getClientRects().length > 0 && !e.closest(".sr-only");
    const inSentence = (a) => a.tagName === "A" && a.parentElement && a.parentElement.textContent.replace(a.textContent, "").trim().length > 0;
    const small = [];
    for (const e of document.querySelectorAll('a[href], button, input:not([type=hidden]), select, summary, label.button')) {
      if (!vis(e) || e.classList.contains("sr-only") || inSentence(e)) continue;
      const box = (e.type === "checkbox" || e.type === "radio") ? e.closest("label") ?? e : e;
      const r = box.getBoundingClientRect();
      if (r.width < 43.5 || r.height < 43.5) small.push(Math.round(r.width) + "×" + Math.round(r.height) + " " + JSON.stringify((box.textContent || box.id).trim().slice(0, 40)));
    }
    return { small, overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth) };
  })()`);
  const file = `${String(++shotN).padStart(2, "0")}-${name}.png`;
  const png = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(SHOTS, file), Buffer.from(png.result.data, "base64"));
  screens.push({ shot: file, ...m });
  return file;
}

/** Fills the fields of the current section that appear in `vals`, by touch where a phone would. */
async function fillSection(vals: Record<string, string>, model: InteractionModel): Promise<number> {
  let n = 0;
  for (const f of model.fields) {
    if (!(f.somPath in vals)) continue;
    const id = fieldId(f.somPath);
    const v = vals[f.somPath];
    const present = await evalJs<boolean>(`(() => { const e = document.getElementById(${JSON.stringify(id)}) ?? document.getElementById(${JSON.stringify(id + "-0")}); return !!e && e.checkVisibility(); })()`);
    if (!present) continue;
    if (f.uiType === "exclGroup") {
      const i = f.options!.findIndex((o) => o.value === v);
      await tap(`label[for="${id}-${i}"]`);
    } else if (f.uiType === "checkButton") {
      const checked = await evalJs<boolean>(`document.getElementById(${JSON.stringify(id)}).checked`);
      if (checked !== (v === f.options![0].value)) await tap(`label[for="${id}"]`);
    } else if (f.uiType === "choiceList" || f.uiType === "dateTimeEdit") {
      // Native pickers (select list, date wheel) are drawn by the OS and cannot be tapped here.
      await tap(`#${id}`);
      await evalJs(`(() => { const e = document.getElementById(${JSON.stringify(id)}); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); e.blur(); })()`);
    } else {
      await tap(`#${id}`);
      await evalJs(`document.getElementById(${JSON.stringify(id)}).select()`);
      await page.send("Input.insertText", { text: v });
      await evalJs(`document.getElementById(${JSON.stringify(id)}).blur()`);
    }
    n++;
    await sleep(60);
  }
  await sleep(250);
  return n;
}

async function walkForm(app: string, vals: Record<string, string>, model: InteractionModel): Promise<{ sections: number; filled: number }> {
  let sections = 0, filled = 0;
  for (let i = 0; i < 40; i++) {
    sections++;
    filled += await fillSection(vals, model);
    if (sections <= 3 || i % 5 === 0) await screen(`${app}-section-${sections}`);
    if (await tapText("Next section")) { await sleep(250); continue; }
    break;
  }
  await screen(`${app}-last-section`);
  return { sections, filled };
}

async function reviewAndDownload(app: string): Promise<{ ok: boolean; detail: string; shot: string; file?: string }> {
  await tapText("Review answers"); await sleep(400);
  const problems = await evalJs<string[]>(`[...document.querySelectorAll(".problems li")].map((l) => l.textContent.trim())`);
  await tap("label[for=ack]"); await sleep(200);
  const shot = await screen(`${app}-review`);
  const before = new Set(readdirSync(DL));
  await tapText("Download PDF");
  let file: string | undefined;
  for (let i = 0; i < 40 && !file; i++) { await sleep(250); file = readdirSync(DL).find((f) => !before.has(f) && !f.endsWith(".crdownload")); }
  const status = await evalJs<string>(`document.querySelector(".status")?.textContent ?? ""`);
  await screen(`${app}-downloaded`);
  return { ok: problems.length === 0 && !!file, detail: `${problems.length} problem(s) on review${problems.length ? ": " + problems.slice(0, 3).join(" | ") : ""}; download: ${file ?? "none"}; status: ${status.slice(0, 90)}`, shot, file };
}

const model5257 = parseModel(json(M5257) as InteractionModel);
const model5645 = parseModel(json(M5645) as InteractionModel);
const dataValues = (m: InteractionModel, vals: Record<string, string>) => Object.fromEntries(Object.entries(vals).map(([k, v]) => [m.fields.find((f) => f.somPath === k)!.dataPath, v]));

try {
  // ── 2. IMM 5257 ───────────────────────────────────────────────────────────────────────────
  await page.send("Page.navigate", { url: base }); await sleep(1200);
  const landingShot = await screen("landing");
  const links = await evalJs<string[]>(`[...document.querySelectorAll(".apps h2 a")].map((a) => a.getAttribute("href"))`);
  step("landing page", links.length === 3, `links: ${links.join(", ")}`, landingShot);

  await tap('a[href="./imm5257/"]'); await sleep(1500);
  const entranceShot = await screen("imm5257-entrance");
  await tapText("Revive it"); await sleep(400);
  const pick = await evalJs<boolean>(`!!document.querySelector("#original")`);
  const welcomeShot = await screen("imm5257-welcome");
  step("IMM 5257 entrance → welcome", pick, `"Revive it" tapped; file picker shown: ${pick}`, entranceShot);
  // The OS file chooser cannot be driven; the file is handed to the input as a phone's chooser would.
  await setFile("#original", "fixtures/imm5257/imm5257e.pdf");
  appStarted = true;
  const s1 = await evalJs<string>(`document.querySelector(".banner .eyebrow")?.textContent ?? ""`);
  step("IMM 5257 blank official form accepted", s1.startsWith("Section 1 of"), `${s1} (blank form: fixtures/imm5257/imm5257e.pdf, the canada.ca file, SHA-256 pinned)`, welcomeShot);
  const w = await walkForm("imm5257", P5257, model5257);
  step("IMM 5257 filled by touch", w.filled === Object.keys(P5257).length, `${w.filled} of ${Object.keys(P5257).length} fictional answers entered across ${w.sections} sections`);
  const r57 = await reviewAndDownload("imm5257");
  step("IMM 5257 review and download", r57.ok, r57.detail, r57.shot);

  // ── 3. IMM 5645 with shared answers ─────────────────────────────────────────────────────
  appStarted = false; // a new page load, not a request made by the filled form
  await page.send("Page.navigate", { url: new URL("imm5645/", base).href }); await sleep(1500);
  await tapText("Skip"); await sleep(300);
  const hasPicker = await evalJs<boolean>(`!!document.querySelector("#prefill")`);
  let copied: Record<string, string> = {};
  if (!hasPicker) {
    step("IMM 5645 copy from IMM 5257", args.url ? null : false, args.url ? "not available: the deployed IMM 5645 has no signed pairs file" : "no prefill picker although the bundle was built with signed pairs");
  } else if (!r57.file) {
    step("IMM 5645 copy from IMM 5257", false, "no IMM 5257 download to copy from");
  } else {
    await setFile("#prefill", join(DL, r57.file));
    const msg = await evalJs<string>(`document.querySelector(".copied-result")?.innerText ?? ""`);
    const shot = await screen("imm5645-copied");
    const prefill = model5645.prefill?.[0] ?? compileShared({ ...(json(SHARED) as SharedFile), reviewed: { by: "e2e", at: "x" } }, SHARED, model5257)!;
    const expect = applyPrefill(prefill, await readAnswers(new Uint8Array(readFileSync(join(DL, r57.file))), prefill), model5645);
    copied = expect.values;
    step("IMM 5645 copy from IMM 5257", msg.startsWith(`Copied ${expect.copied.length} answer`), `${msg.replace(/\s+/g, " ").slice(0, 140)} (expected ${expect.copied.length} from the pairs file)`, shot);
  }
  if (hasPicker && Object.keys(copied).length) {
    // Judge demo shortcut (K12.4): with copied answers present it must ask, and "keep" keeps them.
    await tapText("Fill with fictional answers (for judges)"); await sleep(300);
    const asked = await evalJs<string>(`document.querySelector(".demo-confirm")?.innerText ?? ""`);
    const askShot = await screen("imm5645-demo-asks");
    await tapText("Keep my answers"); await sleep(200);
    const kept = await evalJs<string>(`document.querySelector(".demo .note[role=status]")?.textContent ?? ""`);
    step("judge demo asks before replacing copied answers", /already have \d+ answers? copied/.test(asked) && kept === "Your answers are kept.", `asked: ${asked.replace(/\s+/g, " ").slice(0, 110)}; after "Keep my answers": ${kept}`, askShot);
  }
  await setFile("#original", "fixtures/imm5645/imm5645e.pdf");
  appStarted = true;
  await tapText("Next section"); await sleep(250); // to "You", where the copied answers are
  const shown = await evalJs<Record<string, string>>(`Object.fromEntries([...document.querySelectorAll("input, select")].filter((e) => e.value && e.type !== "checkbox").map((e) => [e.id, e.value]))`);
  const marks = await evalJs<number>(`document.querySelectorAll(".copied").length`);
  const copiedOk = Object.entries(copied).every(([k, v]) => shown[fieldId(k)] === v);
  const youShot = await screen("imm5645-you-copied");
  if (hasPicker) step("IMM 5645 copied answers in the form", copiedOk && marks === Object.keys(copied).length, `${Object.keys(copied).filter((k) => shown[fieldId(k)] === copied[k]).length} of ${Object.keys(copied).length} copied values in their fields, ${marks} "Copied from" marks`, youShot);
  await tapText("Back"); await sleep(250);
  const rest = Object.fromEntries(Object.entries(P5645_ALL).filter(([k]) => !(k in copied)));
  const w45 = await walkForm("imm5645", rest, model5645);
  step("IMM 5645 rest filled by touch", w45.filled === Object.keys(rest).length, `${w45.filled} of ${Object.keys(rest).length} other fictional answers across ${w45.sections} sections`);
  const r45 = await reviewAndDownload("imm5645");
  step("IMM 5645 review and download", r45.ok, r45.detail, r45.shot);

  // ── 4. Read back from the files ─────────────────────────────────────────────────────────
  for (const [label, r, pdf, m, vals] of [
    ["IMM 5257", r57, "fixtures/imm5257/imm5257e.pdf", model5257, P5257],
    ["IMM 5645", r45, "fixtures/imm5645/imm5645e.pdf", model5645, { ...rest, ...copied }],
  ] as const) {
    if (!r.file) { step(`${label} read back`, false, "no file"); continue; }
    copyFileSync(join(DL, r.file), join(OUT, r.file));
    const checks = await verifyFill(new Uint8Array(readFileSync(pdf)), new Uint8Array(readFileSync(join(DL, r.file))), dataValues(m, vals));
    const bad = checks.filter((c) => !c.ok);
    step(`${label} read back from the PDF`, bad.length === 0, `${checks.length - bad.length} of ${checks.length} checks (original bytes untouched, update appended, UR3 range, ${Object.keys(vals).length} answers read from the XFA data)${bad.length ? "; failed: " + bad.slice(0, 3).map((c) => c.name).join(", ") : ""}`);
  }
} catch (e) {
  step("run", false, `stopped: ${(e as Error).stack?.split("\n").slice(0, 3).join(" ")}`);
  await screen("error").catch(() => "");
} finally {
  page.close();
  close();
}

// ── Whole-run checks and report ──────────────────────────────────────────────────────────
const foreign = requests.filter((r) => !r.url.startsWith(origin));
const late = requests.filter((r) => r.afterStart);
step("no request to another origin", foreign.length === 0, foreign.length ? foreign.slice(0, 5).map((r) => r.url).join(", ") : `${requests.length} requests, all to ${origin}`);
step("no request after the form started", late.length === 0, late.length ? late.slice(0, 5).map((r) => r.url).join(", ") : "none (answers stay in the tab)");
step("console errors and exceptions", consoleErrors.length === 0, consoleErrors.length ? consoleErrors.slice(0, 5).join(" | ") : "none");
const small = screens.flatMap((s) => s.small.map((x) => `${s.shot}: ${x}`));
const over = screens.filter((s) => s.overflow > 0);
step("tap targets ≥ 44×44 CSS px on every screen", small.length === 0, small.length ? `${small.length}: ${small.slice(0, 5).join("; ")}` : `${screens.length} screens`);
step("no horizontal overflow at 390 px", over.length === 0, over.length ? over.map((s) => `${s.shot} +${s.overflow}px`).join(", ") : `${screens.length} screens`);

const NOT_PROVEN = [
  "Adobe Acrobat Reader: whether the downloaded PDFs show the answers, keep usage rights and pass Validate (check 4, docs/adobe-check.md, a person must do it).",
  "Real phones and their browsers (iOS Safari, Android Chrome): this is desktop Chrome emulating a phone.",
  "The operating system's file chooser, select-list picker and date wheel: files are handed to the file input and list/date values are set directly; text is typed after a touch tap.",
  args.url ? "" : "The deployed GitHub Pages URL: this run used the same build served locally under /please-wait/. Run again with --url once it is live.",
  args.url ? "Copying answers on the deployed site: its IMM 5645 has no signed pairs file." : "Copying answers with the committed (unsigned) pairs file: the copy step used a temporary signature; the committed site offers no copying until a person signs the file.",
  "Screen readers, zoom and slow devices.",
].filter(Boolean);

const failed = steps.filter((s) => s.ok === false);
const md = `# Mobile end-to-end run

${new Date().toISOString()} · ${args.url ? `deployed site ${base}` : "local Pages build served under /please-wait/"} · Chrome headless, 390×844, mobile, touch emulation · persona: fictional (SPIKETEST / AMUNET, fixtures/imm5257/synthetic_page{1,2,3}.json)

**${failed.length ? `FAIL: ${failed.length} step(s)` : "PASS"}**

| # | Step | Result | Detail | Screenshot |
|---|---|---|---|---|
${steps.map((s) => `| ${s.n} | ${s.name} | ${s.ok === null ? "skipped" : s.ok ? "pass" : "**FAIL**"} | ${s.detail.replace(/\|/g, "/")} | ${s.shot ? `shots/${s.shot}` : ""} |`).join("\n")}

PDFs: ${readdirSync(OUT).filter((f) => f.endsWith(".pdf")).join(", ") || "none"} (they contain the official forms: do not share).

## Not proven by this run

${NOT_PROVEN.map((x) => `- ${x}`).join("\n")}
`;
writeFileSync(join(OUT, "report.md"), md);
writeFileSync(join(OUT, "report.json"), JSON.stringify({ steps, screens, consoleErrors, requests, notProven: NOT_PROVEN }, null, 2));
console.log(`\n${failed.length ? "FAIL" : "PASS"}  report: out/e2e/report.md`);
process.exit(failed.length ? 1 : 0);
