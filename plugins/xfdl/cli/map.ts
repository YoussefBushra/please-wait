// Usage: npm run map:xfdl -- <form.xfdl> <out.json> --form-name <name> --version <v> [--now ISO]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import { parseModel } from "../../../core/schema.ts";
import { stableStringify } from "../../../core/json.ts";
import { mapXfdl } from "../src/map.ts";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { now: { type: "string" }, "form-name": { type: "string" }, version: { type: "string" } } });
const [src, out] = positionals;
if (!src || !out || !values["form-name"] || !values.version) { console.error("usage: map:xfdl -- <form.xfdl> <out.json> --form-name <name> --version <v> [--now ISO]"); process.exit(2); }
const model = parseModel(await mapXfdl(new Uint8Array(readFileSync(src)), {
  scope: [], formName: values["form-name"], version: values.version, now: values.now ?? new Date().toISOString(),
}));
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, stableStringify(model));
const tally = (k: string[]) => k.reduce<Record<string, number>>((m, x) => ((m[x] = (m[x] ?? 0) + 1), m), {});
console.log(`fields: ${model.fields.length}`, "rules:", tally(model.rules.map((r) => r.status)));
console.log(`wrote ${out}`);
