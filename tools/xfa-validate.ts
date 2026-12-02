// Runs the IMM 5257 form's own Validate logic (validateForm.validateCompletedForm, plus the
// open-time initialize/calculate/ready scripts) over the data exported in a filled PDF, in the
// node:vm simulation of tools/xfa-sim.ts. Development and tests only.
// Usage: node tools/xfa-validate.ts <filled.pdf> [--order pre|post|both] [--json]
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { childElements, parseXml } from "../plugins/xfa/src/datasets.ts";
import { resolveDataPathIn } from "../plugins/xfa/src/map/binding.ts";
import { PdfDocument } from "../plugins/xfa/src/pdf/document.ts";
import { findPacket, packetText } from "../plugins/xfa/src/xfa.ts";
import { simulate, type SimReport } from "./xfa-sim.ts";

export async function validateFilled(pdf: Uint8Array, modelPath: string, initOrder: "pre" | "post"): Promise<SimReport> {
  const doc = await PdfDocument.load(pdf);
  const template = await packetText(doc, await findPacket(doc, "template"));
  const datasets = parseXml(await packetText(doc, await findPacket(doc, "datasets")));
  const model = JSON.parse(readFileSync(modelPath, "utf8")) as { fields: { somPath: string; dataPath: string }[] };
  const byField = new Map(model.fields.map((f) => [f.somPath, f.dataPath]));
  const root = parseXml(template).documentElement!;
  const data = (() => { const d = datasets.getElementsByTagNameNS("http://www.xfa.org/schema/xfa-data/1.0/", "data")[0]; return d; })();
  const valueAt = (path: string) => {
    let node: Element | undefined = data;
    for (const seg of path.split("/")) {
      const m = /^(.*)\[(\d+)\]$/.exec(seg);
      node = node ? childElements(node).filter((c) => c.localName === (m ? m[1] : seg))[m ? Number(m[2]) : 0] : undefined;
      if (!node) return undefined;
    }
    return childElements(node!).length ? undefined : node!.textContent ?? "";
  };
  return simulate(template, { initOrder, dataPathOf: (som) => byField.get(som) || resolveDataPathIn(root, som), valueAt });
}
type Element = import("@xmldom/xmldom").Element;

export function printReport(r: SimReport, label: string): void {
  const short = (s: string) => s.replace(/^form1\./, "");
  console.log(`\n=== ${label}`);
  console.log(`validateCompletedForm returned: ${JSON.stringify(r.result)} · globFirstField: ${r.globFirstField || "(none)"}`);
  console.log(`messages (${r.messages.length}):`); for (const m of r.messages) console.log("  " + m.replace(/\s+/g, " ").slice(0, 220));
  console.log(`values changed by the form's scripts (${r.changes.length}):`); for (const c of r.changes) console.log(`  ${short(c.field)}: ${JSON.stringify(c.from)} -> ${JSON.stringify(c.to)}  by ${c.by}`);
  console.log(`fields named as a problem (${r.firstFields.length}):`); for (const f of r.firstFields) console.log("  " + short(f));
  console.log(`marked incorrect (${new Set(r.markedIncorrect).size}): ${[...new Set(r.markedIncorrect)].map(short).join(", ")}`);
  console.log(`required but empty, visible (${r.requiredEmpty.length}): ${r.requiredEmpty.map(short).join(", ")}`);
  console.log(`script errors (${r.errors.length}):`); for (const e of r.errors.slice(0, 15)) console.log("  " + e.slice(0, 200));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { order: { type: "string", default: "both" }, model: { type: "string", default: "fixtures/imm5257/interaction_model.json" } } });
  const pdf = new Uint8Array(readFileSync(positionals[0]));
  for (const o of values.order === "both" ? (["pre", "post"] as const) : [values.order as "pre" | "post"]) printReport(await validateFilled(pdf, values.model!, o), `${positionals[0]} · initialize order ${o}`);
}
