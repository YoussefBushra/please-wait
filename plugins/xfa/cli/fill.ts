// Usage: node plugins/xfa/cli/fill.ts <form.pdf> <values.json> <out.pdf>
import { readFileSync, writeFileSync } from "node:fs";
import { fillXfa } from "../src/fill.ts";
import { args, readJson } from "./args.ts";

const [input, values, out] = args("fill.ts <form.pdf> <values.json> <out.pdf>", 3);
const original = new Uint8Array(readFileSync(input));
const filled = await fillXfa(original, readJson(values));
writeFileSync(out, filled);
console.log(`wrote ${out}: ${original.length} -> ${filled.length} bytes`);
