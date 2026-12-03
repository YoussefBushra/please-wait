// Task K.16: the GitHub Pages site (necropolis-kit K6.6): the product at the root, the kit's
// landing page at kit/, the XFDL demo, redirects from the old IRCC app paths. Built into a temp
// folder with the same script the workflow runs; every asset an index.html references must exist relative to it, so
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
const pages = ["index.html", "kit/index.html", "xfdl/index.html", "imm5257/index.html", "imm5645/index.html"];

test("site: the product at the root, the kit at kit/ with its links, the XFDL demo, redirects from the old apps", () => {
  for (const p of pages) assert.ok(existsSync(join(SITE, p)), p);
  assert.match(readFileSync(join(SITE, "index.html"), "utf8"), /<title>plz wait: fill IMM 5257 on your phone<\/title>/);
  const kit = readFileSync(join(SITE, "kit/index.html"), "utf8");
  for (const href of ["../imm5257/", "../imm5645/", "../xfdl/"]) assert.ok(kit.includes(`href="${href}"`), href);
  assert.match(kit, /version 01-11-2026/);
  assert.match(kit, /version 01-01-2021/);
  for (const old of ["imm5257", "imm5645"]) {
    assert.deepEqual(readdirSync(join(SITE, old)), ["index.html"], `${old}/ serves no old build`);
    const html = readFileSync(join(SITE, old, "index.html"), "utf8");
    assert.match(html, /<meta http-equiv="refresh" content="0; url=\.\.\/" \/>/);
    assert.match(html, /<link rel="canonical" href="https:\/\/youssefbushra\.github\.io\/please-wait\/" \/>/);
    assert.match(html, /<a href="\.\.\/">plz wait<\/a>/, "a visible link too");
  }
});

test("landing page: project links, video placeholder, fastest-path sentence, app-only preview with alt text", () => {
  const html = readFileSync(join(SITE, "kit/index.html"), "utf8");
  assert.ok(html.includes('href="https://github.com/youssefbushra/please-wait"'));
  assert.ok(html.includes('href="https://github.com/youssefbushra/please-wait/blob/main/docs/KIRO_WRITEUP.md"'));
  assert.ok(html.includes('<a href="https://youtu.be/89ziIIwVW50" rel="noopener noreferrer">Demo video</a>'));
  assert.match(html, /XFDL demo needs nothing to download/);
  const imgs = [...html.matchAll(/<img [^>]*>/g)].map((m) => m[0]);
  assert.equal(imgs.length, 3);
  for (const i of imgs) {
    assert.match(i, /src="\.\/preview-[1-3]-[a-z]+\.png"/, i);
    assert.match(i, /alt="[^"]{40,}"/, i);
  }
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

test("the site never contains a PDF: no .pdf file, no PDF bytes, no base64 PDF (K11.1)", () => {
  for (const f of files(SITE)) {
    assert.ok(!/\.pdf$/i.test(f), `${f} is a PDF`);
    const bytes = readFileSync(f);
    assert.equal(bytes.indexOf(Buffer.from("%PDF-")), -1, `${f} contains PDF bytes`);
    assert.doesNotMatch(bytes.toString("latin1"), /JVBERi0/, `${f} contains a base64 PDF`);
  }
});

test("the Pages workflow never downloads an official form (fetch-forms is local only)", () => {
  const wf = readFileSync(".github/workflows/pages.yml", "utf8").split("\n").filter((l) => !l.trim().startsWith("#")).join("\n");
  assert.doesNotMatch(wf, /fetch-forms|fetch-fixtures|canada\.ca|\.pdf|npm test|pretest/);
  assert.match(wf, /npm ci --ignore-scripts/); // no lifecycle scripts, so no pretest download either
});

test("the product at the root finds its pdf.js worker and links the kit, the repo, the write-up and the video", () => {
  const assets = readdirSync(join(SITE, "assets"));
  const worker = assets.find((n) => /^pdf\.worker.*\.mjs$/.test(n));
  assert.ok(worker, "pdf.js worker missing");
  const js = assets.filter((n) => n.endsWith(".js")).map((n) => readFileSync(join(SITE, "assets", n), "utf8")).join("\n");
  assert.ok(js.includes(worker), "the bundle does not reference the worker by its relative name");
  for (const url of ["./kit/", "https://github.com/youssefbushra/please-wait", "https://github.com/youssefbushra/please-wait/blob/main/docs/KIRO_WRITEUP.md", "https://youtu.be/89ziIIwVW50"]) assert.ok(['"', "'", "`"].some((q) => js.includes(`${q}${url}${q}`)), url);
});

test("every page has a CSP with connect-src 'none'", () => {
  for (const p of pages) assert.match(readFileSync(join(SITE, p), "utf8"), /connect-src 'none'/, p);
});
