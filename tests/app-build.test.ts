// Task 1.12: the Vite app builds, carries a strict CSP, and ships no reviewed data.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const DIST = "apps/ircc-visa/dist";
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : [join(dir, n)]));
}

execFileSync("npm", ["run", "build", "-w", "apps/ircc-visa"], { stdio: "pipe" });

test("vite build produces index.html and a script", () => {
  assert.ok(existsSync(join(DIST, "index.html")));
  assert.ok(files(DIST).some((f) => f.endsWith(".js")));
});

test("index.html has a CSP with connect-src 'none' and no external scripts", () => {
  const html = readFileSync(join(DIST, "index.html"), "utf8");
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /connect-src 'none'/);
  assert.doesNotMatch(html, /<script[^>]+src="https?:/);
});

test("dist contains no reviewed/ data (provenance may cite the file path, but not its contents)", () => {
  for (const f of files(DIST)) {
    assert.ok(!f.includes("reviewed"), f);
    if (/\.(js|html|css)$/.test(f)) {
      const text = readFileSync(f, "utf8");
      assert.doesNotMatch(text, /translationNote|"cases"|"citation"|"ignored"/, f);
    }
  }
});
