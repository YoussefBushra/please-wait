// Usage: node plugins/xfa/cli/inspect.ts <form.pdf> <outdir>
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { inspectXfa } from "../src/inspect.ts";
import { args } from "./args.ts";

const [pdf, outdir] = args("inspect.ts <form.pdf> <outdir>", 2);
const { report, packets } = await inspectXfa(new Uint8Array(readFileSync(pdf)));
mkdirSync(outdir, { recursive: true });
for (const p of packets) writeFileSync(join(outdir, `packet_${p.name.replace(/[^\w.-]+/g, "_")}.xml`), p.xml);
writeFileSync(join(outdir, "report.json"), JSON.stringify(report, null, 2));
const { field_sample: _, ...summary } = report;
console.log(JSON.stringify(summary, null, 2));
