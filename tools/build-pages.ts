// Builds the GitHub Pages site (necropolis-kit K6.6): the three apps in hosted mode
// (EMBED_ORIGINAL=0 for the IRCC apps: no official PDF in the bundle) plus the landing page.
// Usage: node tools/build-pages.ts [outDir]   (default: site)
// All asset paths are relative (vite base "./"), so the site works under any base path.
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildApp } from "./build-app.ts";

export const SITE_APPS = [
  { workspace: "apps/ircc-visa", slug: "imm5257" },
  { workspace: "apps/imm5645", slug: "imm5645" },
  { workspace: "apps/xfdl-demo", slug: "xfdl" },
  // The review desk (branch review-desk). Not linked from the landing page. No official PDF is
  // bundled: visitors drop a copy they downloaded from canada.ca, or pick the synthetic XFDL form.
  { workspace: "apps/review-desk", slug: "preview" },
];

const out = process.argv[2] ?? "site";
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const app of SITE_APPS) {
  buildApp(app.workspace, { script: "build:pages", inherit: true });
  cpSync(join(app.workspace, "dist-pages"), join(out, app.slug), { recursive: true });
}
cpSync("tools/pages", out, { recursive: true });
writeFileSync(join(out, ".nojekyll"), ""); // serve files as they are
console.log(`site written to ${out}/: ${SITE_APPS.map((a) => a.slug).join(", ")} and index.html`);
