// Usage: npm run inspect:xfdl -- <form.xfdl>
import { readFileSync } from "node:fs";
import { inspect } from "../src/inspect.ts";

const [path] = process.argv.slice(2);
if (!path) { console.error("usage: inspect:xfdl -- <form.xfdl>"); process.exit(2); }
console.log(JSON.stringify(await inspect(new Uint8Array(readFileSync(path))), null, 2));
