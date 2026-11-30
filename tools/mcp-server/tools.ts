// Necropolis MCP tools (design §10). Developer time only, blank official form only.
// Reads the workspace; writes only new files under plugins/xfa/reviewed/.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import type { Element } from "@xmldom/xmldom";
import { sha256Hex } from "../../core/provenance.ts";
import { evaluate } from "../../core/rule-engine.ts";
import { parseModel, type InteractionModel, type Rule } from "../../core/schema.ts";
import { parseXml } from "../../plugins/xfa/src/datasets.ts";
import { inspectXfa } from "../../plugins/xfa/src/inspect.ts";
import { cutFunction } from "../../plugins/xfa/src/map/js-tokens.ts";
import { checkReviewed, findOwnerScript, type ReviewedFile } from "../../plugins/xfa/src/map/reviewed.ts";
import { PdfDocument } from "../../plugins/xfa/src/pdf/document.ts";
import { findPacket, packetText } from "../../plugins/xfa/src/xfa.ts";

export const ROOT = resolve(dirname(new URL(import.meta.url).pathname), "../..");
const MODEL = "fixtures/imm5257/interaction_model.json";

function inWorkspace(p: string): string {
  const abs = resolve(ROOT, p);
  if (relative(ROOT, abs).startsWith("..")) throw new Error(`path outside the workspace: ${p}`);
  return abs;
}

const templates = new Map<string, Element>();
async function template(pdfPath: string): Promise<Element> {
  const abs = inWorkspace(pdfPath);
  if (!templates.has(abs)) {
    const doc = await PdfDocument.load(new Uint8Array(readFileSync(abs)));
    templates.set(abs, parseXml(await packetText(doc, await findPacket(doc, "template"))).documentElement!);
  }
  return templates.get(abs)!;
}

const pdfOf = (a: { pdfPath?: string }) => a.pdfPath ?? process.env.PDF_PATH ?? "fixtures/imm5257/imm5257e.pdf";

export const TOOLS = [
  {
    name: "inspect_form",
    description: "Run the XFA inspect pipeline on a blank official PDF in the workspace and return the report.",
    inputSchema: { type: "object", properties: { pdfPath: { type: "string" } } },
    async run(a: { pdfPath?: string }) {
      const { report } = await inspectXfa(new Uint8Array(readFileSync(inWorkspace(pdfOf(a)))));
      return report;
    },
  },
  {
    name: "get_script",
    description: "Source text and SHA-256 of a field or subform event script, e.g. somPath form1.Page1.PersonalDetails.PCRIndicator.Yes, event event:click.",
    inputSchema: { type: "object", required: ["somPath", "event"], properties: { somPath: { type: "string" }, event: { type: "string" }, pdfPath: { type: "string" } } },
    async run(a: { somPath: string; event: string; pdfPath?: string }) {
      const text = findOwnerScript(await template(pdfOf(a)), a.somPath, a.event);
      return { text, sha256: await sha256Hex(text) };
    },
  },
  {
    name: "get_function",
    description: "Source text and SHA-256 of one function in a script object (e.g. script val, fn validateName), plus the script object's SHA-256.",
    inputSchema: { type: "object", required: ["script", "fn"], properties: { script: { type: "string" }, fn: { type: "string" }, pdfPath: { type: "string" } } },
    async run(a: { script: string; fn: string; pdfPath?: string }) {
      const root = await template(pdfOf(a));
      const obj = Array.from(root.getElementsByTagName("script")).find((s) => s.getAttribute("name") === a.script);
      if (!obj) throw new Error(`script object ${a.script} not found`);
      const text = cutFunction(obj.textContent ?? "", a.fn);
      return { text, sha256: await sha256Hex(text), objectSha256: await sha256Hex(obj.textContent ?? "") };
    },
  },
  {
    name: "propose_rule",
    description: "Validate a reviewed translation file (hashes, verbatim citations, cases run in the real engine) and write it under plugins/xfa/reviewed/ if valid. reviewed must be null; existing files are never overwritten.",
    inputSchema: { type: "object", required: ["file", "data"], properties: { file: { type: "string" }, data: { type: "object" }, pdfPath: { type: "string" } } },
    async run(a: { file: string; data: ReviewedFile; pdfPath?: string }) {
      const file = a.file.replace(/\\/g, "/");
      const model = parseModel(JSON.parse(readFileSync(resolve(ROOT, MODEL), "utf8")) as InteractionModel);
      const withRules = (rules: Rule[]): InteractionModel => ({ ...model, rules });
      const errors = await checkReviewed(await template(pdfOf(a)), a.data, file, model, {
        validate: (rules) => { parseModel(withRules(rules)); },
        evaluate: (rules, values) => evaluate(withRules(rules), values, { now: new Date() }),
      });
      const abs = inWorkspace(file);
      if (!errors.length && existsSync(abs)) errors.push(`${file} already exists; propose a new file name`);
      if (errors.length) return { valid: false, errors };
      mkdirSync(dirname(abs), { recursive: true });
      writeFileSync(abs, JSON.stringify(a.data, null, 2) + "\n", { flag: "wx" });
      return { valid: true, errors: [], written: file };
    },
  },
  {
    name: "run_rule_tests",
    description: "Run the reviewed-translation and differential tests and return pass/fail counts.",
    inputSchema: { type: "object", properties: {} },
    async run() {
      let out = "";
      try {
        // Drop NODE_TEST_CONTEXT so a server started from inside a test run still gets plain output.
        const { NODE_TEST_CONTEXT: _, ...env } = process.env;
        out = execFileSync(process.execPath, ["--test", "tests/reviewed.test.ts", "tests/differential.test.ts"], { cwd: ROOT, encoding: "utf8", stdio: "pipe", env });
      } catch (e) {
        out = String((e as { stdout?: string }).stdout ?? "");
      }
      const n = (k: string) => Number(new RegExp(`^ℹ ${k} (\\d+)`, "m").exec(out)?.[1] ?? NaN);
      const failures = [...out.matchAll(/^✖ (.+?) \(\d/gm)].map((m) => m[1]);
      return { pass: n("pass"), fail: n("fail"), failures: [...new Set(failures)] };
    },
  },
];
