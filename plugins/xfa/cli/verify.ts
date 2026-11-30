// Usage: node plugins/xfa/cli/verify.ts <original.pdf> <filled.pdf> <values.json>
//        node plugins/xfa/cli/verify.ts --model <original.pdf> <interaction_model.json>
import { readFileSync } from "node:fs";
import { parseModel } from "../../../core/schema.ts";
import { renderCheck } from "../src/render-check.ts";
import { verifyModel } from "../src/verify-model.ts";
import { verifyFill } from "../src/verify.ts";
import { args, printChecks, readJson } from "./args.ts";

if (process.argv[2] === "--model") {
  const [, pdfPath, modelPath] = args("verify.ts --model <original.pdf> <interaction_model.json>", 3);
  const model = parseModel(JSON.parse(readFileSync(modelPath, "utf8")));
  const ok = printChecks(await verifyModel(new Uint8Array(readFileSync(pdfPath)), model));
  console.log("\nRESULT:", ok ? "PASS" : "FAIL");
  process.exit(ok ? 0 : 1);
}

const [orig, filledPath, valuesPath] = args("verify.ts <original.pdf> <filled.pdf> <values.json>", 3);
const original = new Uint8Array(readFileSync(orig));
const filled = new Uint8Array(readFileSync(filledPath));
const values = readJson(valuesPath);
const ok = printChecks([...(await verifyFill(original, filled, values)), ...(await renderCheck(filled, values))]);
console.log("\nRESULT:", ok ? "PASS" : "FAIL");
process.exit(ok ? 0 : 1);
