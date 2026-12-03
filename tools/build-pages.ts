// Builds the GitHub Pages site (necropolis-kit K6.6). The product (apps/review-desk) is the
// root; the kit's original landing page is at kit/; the XFDL demo stays at xfdl/. The old
// IMM 5257 and IMM 5645 apps are no longer served: their paths redirect to the root, so an old
// link cannot open a different product with different counts. No official PDF is bundled.
// Usage: node tools/build-pages.ts [outDir]   (default: site)
// All asset paths are relative (vite base "./"), so the site works under any base path.
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildApp } from "./build-app.ts";

export const SITE_APPS = [
  { workspace: "apps/review-desk", slug: "." },
  { workspace: "apps/xfdl-demo", slug: "xfdl" },
];

/** Old paths that now open the root. */
export const REDIRECTS = ["imm5257", "imm5645"];

const ROOT_URL = "https://youssefbushra.github.io/please-wait/";

/** A static redirect for GitHub Pages: meta refresh, canonical link, and a link to follow. */
export function redirectPage(): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'none'; script-src 'none'; connect-src 'none'; base-uri 'none'; form-action 'none'" />
    <meta http-equiv="refresh" content="0; url=../" />
    <link rel="canonical" href="${ROOT_URL}" />
    <meta name="robots" content="noindex" />
    <title>plz wait: moved to the front page</title>
  </head>
  <body>
    <p>This form now opens on the front page: <a href="../">plz wait</a>.</p>
  </body>
</html>
`;
}

const out = process.argv[2] ?? "site";
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const app of SITE_APPS) {
  buildApp(app.workspace, { script: "build:pages", inherit: true });
  cpSync(join(app.workspace, "dist-pages"), join(out, app.slug), { recursive: true });
}
cpSync("tools/pages", join(out, "kit"), { recursive: true });
for (const slug of REDIRECTS) {
  mkdirSync(join(out, slug), { recursive: true });
  writeFileSync(join(out, slug, "index.html"), redirectPage());
}
writeFileSync(join(out, ".nojekyll"), ""); // serve files as they are
console.log(`site written to ${out}/: the product at the root, kit/, xfdl/, and redirects from ${REDIRECTS.join(", ")}`);
