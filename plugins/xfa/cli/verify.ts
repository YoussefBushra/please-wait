// Usage: node plugins/xfa/cli/verify.ts <original.pdf> <filled.pdf> <values.json>
import { readFileSync } from "node:fs";
import { renderCheck } from "../src/render-check.ts";
import { verifyFill } from "../src/verify.ts";
import { args, printChecks, readJson } from "./args.ts";

const [orig, filledPath, valuesPath] = args("verify.ts <original.pdf> <filled.pdf> <values.json>", 3);
const original = new Uint8Array(readFileSync(orig));
const filled = new Uint8Array(readFileSync(filledPath));
const values = readJson(valuesPath);
const ok = printChecks([...(await verifyFill(original, filled, values)), ...(await renderCheck(filled, values))]);
console.log("\nRESULT:", ok ? "PASS" : "FAIL");
process.exit(ok ? 0 : 1);
