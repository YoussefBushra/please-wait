// Tasks 1.12 / K.8: every revival app builds with the shared core UI, carries a strict CSP,
// ships no reviewed data, and stays configuration-sized.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : [join(dir, n)]));
}

for (const app of ["ircc-visa", "imm5645", "xfdl-demo"]) {
  const DIST = `apps/${app}/dist`;
  execFileSync("npm", ["run", "build", "-w", `apps/${app}`], { stdio: "pipe" });

  test(`${app}: vite build produces index.html and a script`, () => {
    assert.ok(existsSync(join(DIST, "index.html")));
    assert.ok(files(DIST).some((f) => f.endsWith(".js")));
  });

  test(`${app}: CSP with connect-src 'none' and no external scripts`, () => {
    const html = readFileSync(join(DIST, "index.html"), "utf8");
    assert.match(html, /Content-Security-Policy/);
    assert.match(html, /connect-src 'none'/);
    assert.doesNotMatch(html, /<script[^>]+src="https?:/);
  });

  test(`${app}: dist contains no reviewed/ data (provenance may cite the file path, but not its contents)`, () => {
    for (const f of files(DIST)) {
      assert.ok(!f.includes("reviewed"), f);
      if (/\.(js|html|css)$/.test(f)) assert.doesNotMatch(readFileSync(f, "utf8"), /translationNote|"cases"|"citation"|"ignored"/, f);
    }
  });

  test(`${app}: main.ts is configuration (under 80 lines, no DOM building)`, () => {
    const src = readFileSync(`apps/${app}/src/main.ts`, "utf8");
    assert.ok(src.split("\n").length < 80);
    assert.doesNotMatch(src, /createElement|innerHTML|addEventListener/);
  });
}

for (const app of ["ircc-visa", "imm5645"]) {
  test(`hosted ${app} build (EMBED_ORIGINAL=0) does not contain the official PDF`, () => {
    execFileSync("npm", ["run", "build:pages", "-w", `apps/${app}`], { stdio: "pipe" });
    const js = files(`apps/${app}/dist-pages`).filter((f) => f.endsWith(".js"));
    assert.ok(js.length > 0);
    for (const f of js) {
      const text = readFileSync(f, "utf8");
      assert.doesNotMatch(text, /JVBERi0/, `${f} embeds a PDF`); // base64 of "%PDF-"
      assert.ok(text.length < 1_500_000, `${f} is ${text.length} bytes`);
    }
  });
}

test("the XFDL app does not bundle the PDF/XFA code", () => {
  for (const f of files("apps/xfdl-demo/dist")) if (f.endsWith(".js")) assert.doesNotMatch(readFileSync(f, "utf8"), /FlateDecode|AESV2|xfa:datasets/, f);
});
