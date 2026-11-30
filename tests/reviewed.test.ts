// Task X.2: reviewed translations of the form's validateForm functions.
// Every case runs through the real engine with the entry's rules forced active, so a translation
// without passing cases fails npm test. Binding and review status are tested separately.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { evaluate } from "../core/rule-engine.ts";
import { parseModel, type InteractionModel } from "../core/schema.ts";
import { parseXml } from "../plugins/xfa/src/datasets.ts";
import { cutFunction } from "../plugins/xfa/src/map/js-tokens.ts";
import { bindReviewed, type ReviewedFile } from "../plugins/xfa/src/map/reviewed.ts";

const DIR = "plugins/xfa/reviewed/imm5257";
const FILES = readdirSync(DIR).filter((n) => n.endsWith(".json")).sort().map((n) => `${DIR}/${n}`);
const FILE = `${DIR}/validate-form.json`;
const data = JSON.parse(readFileSync(FILE, "utf8")) as ReviewedFile;
const root = parseXml(readFileSync("out/inspect/packet_template.xml", "utf8")).documentElement!;
const model = parseModel(JSON.parse(readFileSync("fixtures/imm5257/interaction_model.json", "utf8")) as InteractionModel);
const opts = { now: new Date(2026, 10, 30, 12, 0, 0) };
const objectText = (name: string) => Array.from(root.getElementsByTagName("script")).find((s) => s.getAttribute("name") === name)!.textContent!;

for (const file of FILES) {
  const d = JSON.parse(readFileSync(file, "utf8")) as ReviewedFile;
  const object = objectText(d.source.script);

  test(`${file}: citations verbatim, ignored list, positive and negative cases, translatedBy`, () => {
    assert.match(d.translatedBy, /Kiro/);
    for (const e of d.entries) {
      assert.ok(cutFunction(object, e.fn).includes(e.citation), `${e.fn}: citation not in source`);
      for (const x of e.alsoFunctions ?? []) assert.ok(cutFunction(objectText(x.script), x.fn).includes(x.citation), `${x.script}.${x.fn}: citation`);
      assert.ok(e.ignored.length > 0, e.fn);
      assert.ok(e.cases.length >= 2, e.fn);
      assert.ok(e.cases.some((c) => (c.expect.issues ?? []).length > 0 || Object.values(c.expect.enabled ?? {}).includes(false)), `${e.fn}: no negative case`);
      assert.ok(e.cases.some((c) => (c.expect.noIssues ?? []).length > 0 || Object.values(c.expect.enabled ?? {}).includes(true)), `${e.fn}: no positive case`);
    }
  });

  for (const [k, entry] of d.entries.entries()) {
    test(`${file}: cases for ${entry.fn} (${entry.citation})`, async () => {
      const ruleIds = new Set(entry.rules.map((r) => `${d.source.script}#${entry.fn}/${r.id}`));
      const rules = (await bindReviewed(root, d, file)).filter((r) => ruleIds.has(r.id));
      assert.equal(rules.length, entry.rules.length);
      const m = structuredClone(model);
      m.rules = m.rules.filter((r) => !ruleIds.has(r.id));
      m.rules.push(...rules.map((r) => ({ ...r, status: "supported" as const })));
      const id = (local: string) => `${d.source.script}#${entry.fn}/${local}`;
      for (const [n, c] of entry.cases.entries()) {
        const ev = evaluate(m, c.values, opts);
        const ids = new Set(ev.issues.map((i) => i.ruleId));
        const where = `entry ${k} case ${n}`;
        for (const [f, on] of Object.entries(c.expect.enabled ?? {})) assert.equal(ev.fieldState[f]?.enabled, on, `${where}: enabled ${f}`);
        for (const f of c.expect.cleared ?? []) assert.equal(ev.values[f], undefined, `${where}: cleared ${f}`);
        for (const i of c.expect.issues ?? []) assert.ok(ids.has(id(i)), `${where}: expected issue ${i}; got ${[...ids].join(", ")}`);
        for (const i of c.expect.noIssues ?? []) assert.ok(!ids.has(id(i)), `${where}: unexpected issue ${i}`);
        for (const [f, v] of Object.entries(c.expect.derived ?? {})) assert.equal(ev.values[f], v, `${where}: derived ${f}`);
      }
    });
  }

  test(`${file}: the committed model carries these rules with translatedBy`, () => {
    const n = d.entries.reduce((x, e) => x + e.rules.length, 0);
    const prefixes = d.entries.map((e) => `${d.source.script}#${e.fn}/`);
    const inModel = model.rules.filter((r) => prefixes.some((p) => r.id.startsWith(p)));
    assert.equal(inModel.length, n);
    assert.ok(inModel.every((r) => r.provenance.translatedBy === d.translatedBy));
  });
}

test("binding: current hashes + reviewed:null → needs-review with the review reason", async () => {
  const rules = await bindReviewed(root, data, FILE);
  assert.equal(rules.length, data.entries.reduce((n, e) => n + e.rules.length, 0));
  if (data.reviewed === null) {
    assert.ok(rules.every((r) => r.status === "needs-review" && r.reason === "translation not yet reviewed by a person"));
  } else {
    assert.ok(rules.every((r) => r.status === "supported"));
  }
});

test("binding: a signed-off file binds as supported", async () => {
  const signed = { ...data, reviewed: { by: "test", at: "2026-11-30" } };
  assert.ok((await bindReviewed(root, signed, FILE)).every((r) => r.status === "supported" && r.provenance.reviewed?.by === "test"));
});

test("binding: an altered fnHash, scriptHash or extra-source hash → needs-review 'source changed'", async () => {
  const signed = structuredClone({ ...data, reviewed: { by: "test", at: "2026-11-30" } });
  signed.entries[0].fnHash = "0".repeat(64);
  const a = await bindReviewed(root, signed, FILE);
  assert.ok(a.filter((r) => r.id.includes(`#${signed.entries[0].fn}/`)).every((r) => r.status === "needs-review" && r.reason === "source changed since translation"));
  assert.ok(a.filter((r) => r.id.includes(`#${signed.entries[1].fn}/`)).every((r) => r.status === "supported"));

  const b = structuredClone({ ...data, reviewed: { by: "test", at: "2026-11-30" } });
  b.source.scriptHash = "0".repeat(64);
  assert.ok((await bindReviewed(root, b, FILE)).every((r) => r.status === "needs-review"));

  const c = structuredClone({ ...data, reviewed: { by: "test", at: "2026-11-30" } });
  const pcor = c.entries.find((e) => e.extraSources?.length)!;
  pcor.extraSources![0].scriptHash = "0".repeat(64);
  assert.ok((await bindReviewed(root, c, FILE)).filter((r) => r.id.includes(`#${pcor.fn}/`)).every((r) => r.status === "needs-review"));
});

