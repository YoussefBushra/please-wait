// Usage: npm run verify:xfdl -- <original.xfdl> <filled.xfdl> <written.json>
// written.json maps PAGE.ITEM to the exact value text expected in the filled file.
import { readFileSync } from "node:fs";
import { printChecks } from "../../xfa/cli/args.ts";
import { verifyXfdl } from "../src/verify.ts";

const [a, b, w] = process.argv.slice(2);
if (!a || !b || !w) { console.error("usage: verify:xfdl -- <original.xfdl> <filled.xfdl> <written.json>"); process.exit(2); }
const ok = printChecks(await verifyXfdl(new Uint8Array(readFileSync(a)), new Uint8Array(readFileSync(b)), JSON.parse(readFileSync(w, "utf8"))));
console.log("\nRESULT:", ok ? "PASS" : "FAIL");
process.exit(ok ? 0 : 1);
