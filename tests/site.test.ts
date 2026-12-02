// Task K.16: the GitHub Pages site (necropolis-kit K6.6). Built into a temp folder with the same
// script the workflow runs; every asset an index.html references must exist relative to it, so
// the site works under any base path (https://<user>.github.io/<repo>/).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";

const SITE = join(mkdtempSync(join(tmpdir(), "site-")), "site");
execFileSync("node", ["tools/build-pages.ts", SITE], { stdio: "pipe" });
const files = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? files(join(d, n)) : [join(d, n)]));
const pages = ["index.html", "imm5257/index.html", "imm5645/index.html", "xfdl/index.html"];

test("site has the landing page and the three apps", () => {
  for (const p of pages) assert.ok(existsSync(join(SITE, p)), p);
  const landing = readFileSync(join(SITE, "index.html"), "utf8");
  for (const href of ["./imm5257/", "./imm5645/", "./xfdl/"]) assert.ok(landing.includes(`href="${href}"`), href);
  assert.match(landing, /version 01-11-2026/);
  assert.match(landing, /version 01-01-2021/);
});

test("every local asset is referenced by a relative path and exists", () => {
  for (const p of pages) {
    const html = readFileSync(join(SITE, p), "utf8");
    const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]).filter((r) => !/^(https?:|data:|mailto:)/.test(r));
    assert.ok(refs.length > 0, p);
    for (const r of refs) {
      assert.ok(!r.startsWith("/"), `${p}: absolute path ${r} breaks under a repo base path`);
      const target = join(SITE, dirname(p), r.split(/[?#]/)[0]);
      assert.ok(existsSync(target), `${p}: ${r} is missing`);
    }
  }
});

test("no bundle on the site contains a PDF, and every page has a CSP with connect-src 'none'", () => {
  for (const f of files(SITE)) {
    if (f.endsWith(".js")) assert.doesNotMatch(readFileSync(f, "utf8"), /JVBERi0/, f);
    assert.ok(!f.endsWith(".pdf"), f);
  }
  for (const p of pages) assert.match(readFileSync(join(SITE, p), "utf8"), /connect-src 'none'/, p);
});
