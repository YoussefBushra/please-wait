// Survey: run inspect and map, unchanged, on other official IRCC forms (developer time only).
// Downloads each form's current English PDF from its canada.ca page into out/forms/ (never
// committed), then prints one JSON line per form. Usage: node tools/survey-forms.ts [form ...]
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseModel } from "../core/schema.ts";
import { childElements, parseXml } from "../plugins/xfa/src/datasets.ts";
import { inspectXfa } from "../plugins/xfa/src/inspect.ts";
import { buildModel } from "../plugins/xfa/src/map/model.ts";

const UA = { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36" };
const DEFAULT = ["imm5645", "imm1294", "imm1295", "imm1344", "imm5476", "imm5409", "imm5406", "imm5532", "imm5669"];
const forms = process.argv.slice(2).length ? process.argv.slice(2) : DEFAULT;
mkdirSync("out/forms", { recursive: true });

for (const f of forms) {
  const path = `out/forms/${f}e.pdf`;
  let url = "";
  if (!existsSync(path)) {
    const html = await (await fetch(`https://www.canada.ca/en/immigration-refugees-citizenship/services/application/application-forms-guides/${f}.html`, { headers: UA })).text();
    const m = html.match(/href="([^"]*\/pdf\/english\/[^"]*?e\.pdf)"/i);
    if (!m) { console.log(JSON.stringify({ form: f, result: "no English PDF link on its canada.ca page" })); continue; }
    url = new URL(m[1], "https://www.canada.ca").href;
    writeFileSync(path, new Uint8Array(await (await fetch(url, { headers: UA })).arrayBuffer()));
  }
  const bytes = new Uint8Array(readFileSync(path));
  const out: Record<string, unknown> = { form: f, url: url || undefined, sha256: createHash("sha256").update(bytes).digest("hex") };
  try {
    const { report, packets } = await inspectXfa(bytes);
    const t = report.template as { fields: number; scripts: number };
    Object.assign(out, { encrypted: !!report.encrypted, usageRights: report.usage_rights, fields: t.fields, scripts: t.scripts });
    const tpl = packets.find((p) => p.name === "template")?.xml ?? "";
    const root = childElements(parseXml(tpl).documentElement!).find((e) => e.localName === "subform");
    const pages = root ? childElements(root).filter((e) => e.localName === "subform" && e.getAttribute("name")).map((e) => `${root.getAttribute("name")}.${e.getAttribute("name")}`) : [];
    try {
      const m = parseModel(await buildModel(bytes, { scope: pages, formName: f, version: "survey", now: "2026-12-01T00:00:00Z" }));
      const st = (s: string) => m.rules.filter((r) => r.status === s).length;
      out.map = { fields: m.fields.length, supported: st("supported"), unsupported: st("unsupported") };
    } catch (e) {
      out.map = `stopped (fail closed): ${(e as Error).message.slice(0, 140)}`;
    }
  } catch (e) {
    out.inspect = `failed: ${(e as Error).message.slice(0, 140)}`;
  }
  console.log(JSON.stringify(out));
}
