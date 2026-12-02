// Usage: node plugins/xfa/cli/map.ts <form.pdf> <out.json> --form-name <name> --version <v>
//          [--scope form1.Page1[,more]] [--now <ISO date>] [--reviewed <dir>] [--steps <file>] [--source <file>] [--shared <pairs file>]...
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { checkShared, compileShared, type SharedFile } from "../../../core/prefill.ts";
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
    shared: { type: "string", multiple: true, default: [] },
    source: { type: "string" },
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
// Attribution of the official form (necropolis-kit K11.6): --source, or source.json next to the steps file.
const sourceFile = values.source ?? join(dirname(values.steps!), "source.json");
const attribution = existsSync(sourceFile)
  ? (({ title, author, url, statement }) => ({ title, author, url, statement }))(JSON.parse(readFileSync(sourceFile, "utf8")))
  : undefined;
const built = await buildModel(new Uint8Array(readFileSync(pdf)), {
  scope: values.scope!.split(",").map((s) => s.trim()).filter(Boolean),
  formName: values["form-name"],
  version: values.version,
  now: values.now ?? new Date().toISOString(),
  reviewed,
  ...(existsSync(values.steps!) ? { steps: JSON.parse(readFileSync(values.steps!, "utf8")).steps } : {}),
  ...(attribution ? { attribution } : {}),
});
// Shared answers (necropolis-kit K9): every citation is checked; only signed pairs reach the model.
const prefill = [];
for (const file of values.shared!) {
  const shared = JSON.parse(readFileSync(file, "utf8")) as SharedFile;
  const source = parseModel(JSON.parse(readFileSync(shared.source.model, "utf8")));
  const errors = checkShared(shared, source, built);
  if (errors.length) {
    console.error(`${file}:\n  ${errors.join("\n  ")}`);
    process.exit(1);
  }
  const compiled = compileShared(shared, file, source);
  if (compiled) prefill.push(compiled);
  else console.log(`${file}: not reviewed yet, no answers will be copied`);
}
const model = parseModel(prefill.length ? { ...built, prefill } : built);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, stableStringify(model));

const tally = (keys: string[]) => keys.reduce<Record<string, number>>((m, k) => ((m[k] = (m[k] ?? 0) + 1), m), {});
console.log(`fields: ${model.fields.length}  (derived: ${model.fields.filter((f) => f.role === "derived").length})`);
console.log("rules by status:", tally(model.rules.map((r) => r.status)));
console.log("inert by reason:", tally(model.inert.map((i) => i.why)));
console.log("unsupported by event:", tally(model.rules.filter((r) => r.status === "unsupported").map((r) => r.eventOrElement.replace(/#\d+$/, ""))));
console.log(`wrote ${out}`);
