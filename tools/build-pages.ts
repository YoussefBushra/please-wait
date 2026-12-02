// Builds the GitHub Pages site (necropolis-kit K6.6): the three apps in hosted mode
// (EMBED_ORIGINAL=0 for the IRCC apps: no official PDF in the bundle) plus the landing page.
// Usage: node tools/build-pages.ts [outDir]   (default: site)
// All asset paths are relative (vite base "./"), so the site works under any base path.
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const SITE_APPS = [
  { workspace: "apps/ircc-visa", slug: "imm5257" },
  { workspace: "apps/imm5645", slug: "imm5645" },
  { workspace: "apps/xfdl-demo", slug: "xfdl" },
];

const out = process.argv[2] ?? "site";
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const app of SITE_APPS) {
  execFileSync("npm", ["run", "build:pages", "-w", app.workspace], { stdio: "inherit" });
  cpSync(join(app.workspace, "dist-pages"), join(out, app.slug), { recursive: true });
}
cpSync("tools/pages", out, { recursive: true });
writeFileSync(join(out, ".nojekyll"), ""); // serve files as they are
console.log(`site written to ${out}/: ${SITE_APPS.map((a) => a.slug).join(", ")} and index.html`);
