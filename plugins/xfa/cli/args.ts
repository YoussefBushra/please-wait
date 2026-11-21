import { readFileSync } from "node:fs";

export function readJson(path: string): Record<string, string> {
  return JSON.parse(readFileSync(path, "utf8"));
}

export function args(usage: string, n: number): string[] {
  const a = process.argv.slice(2);
  if (a.length < n) {
    console.error(`usage: ${usage}`);
    process.exit(2);
  }
  return a;
}

export function printChecks(checks: { name: string; ok: boolean; detail: string }[]): boolean {
  for (const c of checks) console.log(`[${c.ok ? "PASS" : "FAIL"}] ${c.name}: ${c.detail}`);
  return checks.every((c) => c.ok);
}
