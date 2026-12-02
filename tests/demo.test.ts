// Task K.20 (necropolis-kit K12): the judge demo shortcut, in headless Chrome on the built
// IMM 5257 app, bundled and hosted. The review gate, the export and the checks list are the
// normal ones; the file contains the committed fictional answers; a banner says so.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { parseModel, type InteractionModel } from "../core/schema.ts";
import { verifyFill } from "../plugins/xfa/src/verify.ts";
import { CHROME, openPage, serve, type Page } from "../tools/chrome.ts";
import { VALUES } from "./helpers/imm-values.ts";
import { buildApp } from "../tools/build-app.ts";

const skip = CHROME ? false : "no Chrome found: set CHROME_PATH to run the demo-shortcut checks";
const model = parseModel(JSON.parse(readFileSync("fixtures/imm5257/interaction_model.json", "utf8")) as InteractionModel);
const ORIGINAL = new Uint8Array(readFileSync("fixtures/imm5257/imm5257e.pdf"));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Seen { banners: number; answered: string; toFix: string; disabledBeforeAck: boolean; skippedListed: boolean; downloaded: string | null; fileBytes?: Buffer }
const seen: Record<"bundled" | "hosted", Seen | null> = { bundled: null, hosted: null };
let welcomeText = "";
let page: Page;
let close = () => {};

async function runDemo(url: string, hosted: boolean): Promise<Seen> {
  const dl = mkdtempSync(join(tmpdir(), "demo-dl-"));
  await page.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dl });
  await page.send("Page.navigate", { url }); await sleep(1200);
  await page.eval(`[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Skip").click()`); await sleep(300);
  welcomeText = await page.eval<string>(`document.querySelector(".demo")?.innerText ?? ""`);
  if (hosted) {
    await page.send("Page.enable");
    await page.send("Page.setInterceptFileChooserDialog", { enabled: true });
    const opened = new Promise<number>((r, j) => {
      page.on(({ method, params }) => { if (method === "Page.fileChooserOpened") r(params.backendNodeId); });
      setTimeout(() => j(new Error("the shortcut did not open the file chooser")), 10_000);
    });
    // A tap carries user activation; a script click alone would not be allowed to open a chooser.
    await page.send("Runtime.evaluate", { expression: `[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Fill with fictional answers (for judges)").click()`, userGesture: true });
    const backendNodeId = await opened;
    await page.send("DOM.setFileInputFiles", { backendNodeId, files: [join(process.cwd(), "fixtures/imm5257/imm5257e.pdf")] });
    await sleep(2500);
  } else {
    await page.eval(`[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Fill with fictional answers (for judges)").click()`);
    await sleep(1500);
  }
  const st = await page.eval<Omit<Seen, "downloaded">>(`(() => {
    const tally = [...document.querySelectorAll(".tally li")].map((l) => l.textContent.trim());
    const dl = [...document.querySelectorAll("button")].find((b) => b.textContent.startsWith("Download"));
    return { banners: document.querySelectorAll(".demo-banner").length, answered: tally[0] ?? "", toFix: tally[1] ?? "",
      disabledBeforeAck: !!dl?.disabled, skippedListed: !!document.querySelector(".skipped") };
  })()`);
  await page.eval(`(() => { const a = document.getElementById("ack"); a.checked = true; a.dispatchEvent(new Event("change")); })()`); await sleep(200);
  await page.eval(`[...document.querySelectorAll("button")].find((b) => b.textContent.startsWith("Download")).click()`);
  let file: string | null = null;
  for (let i = 0; i < 40 && !file; i++) { await sleep(250); file = readdirSync(dl).find((f) => f.endsWith(".pdf")) ?? null; }
  return { ...st, downloaded: file, fileBytes: file ? readFileSync(join(dl, file)) : undefined };
}

before(async () => {
  if (skip) return;
  const root = mkdtempSync(join(tmpdir(), "demo-apps-"));
  buildApp("apps/ircc-visa", { args: ["--outDir", join(root, "bundled"), "--emptyOutDir"] });
  buildApp("apps/ircc-visa", { args: ["--outDir", join(root, "hosted"), "--emptyOutDir"], env: { EMBED_ORIGINAL: "0" } });
  const { origin, server } = await serve({ "/bundled/": join(root, "bundled"), "/hosted/": join(root, "hosted") });
  page = await openPage();
  close = () => { page.close(); server.close(); };
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  seen.bundled = await runDemo(`${origin}/bundled/`, false);
  seen.hosted = await runDemo(`${origin}/hosted/`, true);
  assert.deepEqual(page.errors, [], "page errors");
}, { timeout: 300_000 });
after(() => close());

test("the welcome screen labels the shortcut and says the answers are fictional and why", { skip }, () => {
  assert.match(welcomeText, /Fill with fictional answers \(for judges\)/);
  assert.match(welcomeText, /made up, not yours/);
  assert.match(welcomeText, /so a judge can see the review and the download in under a minute/);
});

for (const kind of ["bundled", "hosted"] as const) {
  test(`${kind}: opens the review with the fictional answers, a banner, the normal gate and the checks list`, { skip }, () => {
    const s = seen[kind]!;
    assert.equal(s.banners, 2, "banner at the top and next to the download");
    assert.match(s.answered, /^\d+ answered$/);
    assert.ok(Number.parseInt(s.answered, 10) >= Object.keys(VALUES).length, s.answered);
    assert.equal(s.toFix, "0 to fix");
    assert.equal(s.disabledBeforeAck, true, "download stays disabled until the acknowledgement");
    assert.equal(s.skippedListed, true, "checks not run are still listed");
  });

  test(`${kind}: the downloaded file is the normal export and contains the fictional answers`, { skip }, async () => {
    const s = seen[kind]!;
    assert.ok(s.downloaded?.startsWith("imm5257-filled-"), String(s.downloaded));
    const want: Record<string, string> = {};
    for (const [k, v] of Object.entries(VALUES)) want[model.fields.find((f) => f.somPath === k)!.dataPath] = v;
    const checks = await verifyFill(ORIGINAL, new Uint8Array(s.fileBytes!), want);
    assert.deepEqual(checks.filter((c) => !c.ok), []);
  });
}
