// Writes the landing page's three-frame preview (necropolis-kit K11.5: app UI only, no form or
// canada.ca header, no Government of Canada symbol): the headstone entrance, a form section with
// the judge demo's fictional answers, and the review screen. Usage: node tools/landing-preview.ts
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp } from "./build-app.ts";
import { openPage, serve } from "./chrome.ts";

const out = mkdtempSync(join(tmpdir(), "preview-"));
buildApp("apps/ircc-visa", { args: ["--outDir", out, "--emptyOutDir"] });
const { origin, server } = await serve({ "/a/": out });
const page = await openPage(390, 720);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
await page.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 720, deviceScaleFactor: 1, mobile: true });
await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
const click = (t: string) => page.eval(`[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === ${JSON.stringify(t)})?.click()`);
const shot = async (file: string) => {
  const png = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join("tools/pages", file), Buffer.from(png.result.data, "base64"));
};
await page.send("Page.navigate", { url: `${origin}/a/` }); await sleep(1200);
await shot("preview-1-entrance.png");
await click("Skip"); await sleep(300);
await click("Fill with fictional answers (for judges)"); await sleep(1500);
await page.eval(`scrollTo(0, 0)`); await sleep(200);
await shot("preview-3-review.png");
await page.eval(`[...document.querySelectorAll(".block-head button")][2].click()`); await sleep(500); // "Edit" on Sex, date and place of birth
await page.eval(`scrollTo(0, 0)`); await sleep(200);
await shot("preview-2-section.png");
page.close(); server.close();
console.log("wrote tools/pages/preview-{1-entrance,2-section,3-review}.png");
