// Scaffolds a new Necropolis Kit plugin: plugins/<name>/{src,cli} with the
// four verbs as stubs, a deliberately failing test, and package.json scripts.
// Usage: node tools/summon-plugin.ts <kebab-name> [--root <dir>]
// Exit codes: 0 created, 2 invalid name / already exists (nothing written).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const RESERVED = new Set(["xfa", "core", "shared"]);

function refuse(msg: string): never {
  console.error(`summon-plugin: ${msg}`);
  process.exit(2);
}

const argv = process.argv.slice(2);
const rootAt = argv.indexOf("--root");
if (rootAt >= 0 && !argv[rootAt + 1]) refuse("--root needs a directory");
const root = rootAt >= 0 ? argv[rootAt + 1] : process.cwd();
const positional = argv.filter((_, i) => rootAt < 0 || (i !== rootAt && i !== rootAt + 1));
if (positional.length !== 1) refuse("usage: node tools/summon-plugin.ts <kebab-name> [--root <dir>]");
const name = positional[0];
if (!NAME.test(name)) refuse(`"${name}" is not kebab-case (expected e.g. lotus-forms)`);
if (RESERVED.has(name)) refuse(`"${name}" is reserved`);
const dir = join(root, "plugins", name);
if (existsSync(dir)) refuse(`plugins/${name}/ already exists; refusing to overwrite`);
const pkgPath = join(root, "package.json");
if (!existsSync(pkgPath)) refuse(`no package.json in ${root}`);
const testPath = join(root, "tests", `${name}.test.ts`);
if (existsSync(testPath)) refuse(`tests/${name}.test.ts already exists; refusing to overwrite`);

const stub = (verb: string, signature: string, doc: string) => `// ${verb} verb of the ${name} plugin. ${doc}
// Browser-compatible: no node: imports in src/ (see .kiro/steering/tech.md).

// TODO(${name}): implement ${verb}.
export async function ${signature} {
  throw new Error("${name}: ${verb} not implemented");
}
`;

const src: Record<string, string> = {
  "inspect.ts": stub("inspect", "inspect(original: Uint8Array): Promise<Record<string, unknown>>", "Inventory fields, scripts and format masks of a blank form (developer time)."),
  "map.ts": stub("map", "map(original: Uint8Array): Promise<unknown>", "Translate the form's rules into an interaction model with provenance (developer time; agents allowed, results stored as reviewed data)."),
  "verify.ts": stub("verify", "verify(original: Uint8Array, filled: Uint8Array, values: Record<string, string>): Promise<{ name: string; ok: boolean; detail: string }[]>", "Structural checks that a filled file preserves the original (developer time)."),
  "prepare.ts": stub("prepare", "prepare(original: Uint8Array, values: Record<string, string>): Promise<Uint8Array>", "Write the applicant's answers back into the original file (runtime, browser only, zero network)."),
};
const cli = (verb: string) => `// Usage: npm run ${verb}:${name} -- <args>
// TODO(${name}): parse arguments and call ../src/${verb}.ts.
console.error("${name}: ${verb} CLI not implemented");
process.exit(1);
`;
const test = `import assert from "node:assert/strict";
import { test } from "node:test";
import { inspect } from "../plugins/${name}/src/inspect.ts";

// Fails on purpose until the ${name} plugin's inspect verb is implemented.
test("${name}: inspect returns an inventory", async () => {
  const report = await inspect(new Uint8Array());
  assert.equal(typeof report, "object");
});
`;

// Validate package.json before writing anything, so a bad file leaves no partial scaffold.
const pkgText = readFileSync(pkgPath, "utf8");
const pkg = JSON.parse(pkgText);
pkg.scripts ??= {};
for (const verb of ["inspect", "map", "verify"]) {
  const key = `${verb}:${name}`;
  if (key in pkg.scripts) refuse(`package.json already has a "${key}" script`);
  pkg.scripts[key] = `node plugins/${name}/cli/${verb}.ts`;
}

const created: string[] = [];
const write = (rel: string, body: string) => {
  writeFileSync(join(root, rel), body);
  created.push(rel);
};
mkdirSync(join(dir, "src"), { recursive: true });
mkdirSync(join(dir, "cli"), { recursive: true });
mkdirSync(join(root, "tests"), { recursive: true });
for (const [file, body] of Object.entries(src)) write(`plugins/${name}/src/${file}`, body);
for (const verb of ["inspect", "map", "verify"]) write(`plugins/${name}/cli/${verb}.ts`, cli(verb));
write(`tests/${name}.test.ts`, test);
writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + (pkgText.endsWith("\n") ? "\n" : ""));

console.log(`summoned plugins/${name}/`);
for (const f of created) console.log(`  + ${f}`);
console.log(`  + package.json scripts: inspect:${name}, map:${name}, verify:${name}`);
