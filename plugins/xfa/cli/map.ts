// Usage: node plugins/xfa/cli/map.ts <form.pdf> <out.json> --form-name <name> --version <v>
//          [--scope form1.Page1[,more]] [--now <ISO date>] [--reviewed <dir>]
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { parseModel } from "../../../core/schema.ts";
import { buildModel, stableStringify } from "../src/map/model.ts";

const USAGE = "map.ts <form.pdf> <out.json> --form-name <name> --version <v> [--scope form1.Page1] [--now ISO]";
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    scope: { type: "string", default: "form1.Page1,form1.Page2,form1.Page3,form1.Page4,form1.Page5" },
    now: { type: "string" },
    "form-name": { type: "string" },
    version: { type: "string" },
    reviewed: { type: "string", default: "plugins/xfa/reviewed/imm5257" },
    steps: { type: "string", default: "plugins/xfa/forms/imm5257/steps.json" },
  },
});
const [pdf, out] = positionals;
if (!pdf || !out || !values["form-name"] || !values.version) {
  console.error(`usage: ${USAGE}`);
  process.exit(2);
}

const reviewedDir = values.reviewed!;
const reviewed = existsSync(reviewedDir)
  ? readdirSync(reviewedDir).filter((n) => n.endsWith(".json")).sort().map((n) => {
      const file = join(reviewedDir, n);
      return { file, data: JSON.parse(readFileSync(file, "utf8")) };
    })
  : [];
const model = parseModel(await buildModel(new Uint8Array(readFileSync(pdf)), {
  scope: values.scope!.split(",").map((s) => s.trim()).filter(Boolean),
  formName: values["form-name"],
  version: values.version,
  now: values.now ?? new Date().toISOString(),
  reviewed,
  ...(existsSync(values.steps!) ? { steps: JSON.parse(readFileSync(values.steps!, "utf8")).steps } : {}),
}));
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, stableStringify(model));

const tally = (keys: string[]) => keys.reduce<Record<string, number>>((m, k) => ((m[k] = (m[k] ?? 0) + 1), m), {});
console.log(`fields: ${model.fields.length}  (derived: ${model.fields.filter((f) => f.role === "derived").length})`);
console.log("rules by status:", tally(model.rules.map((r) => r.status)));
console.log("inert by reason:", tally(model.inert.map((i) => i.why)));
console.log("unsupported by event:", tally(model.rules.filter((r) => r.status === "unsupported").map((r) => r.eventOrElement.replace(/#\d+$/, ""))));
console.log(`wrote ${out}`);
