// Task 3.4: provenance shown on review: full hash, method, reason, verbatim excerpt ≤ 400 chars.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseModel, type InteractionModel } from "../core/schema.ts";
import { parseXml } from "../plugins/xfa/src/datasets.ts";

const model = parseModel(JSON.parse(readFileSync("fixtures/imm5257/interaction_model.json", "utf8")) as InteractionModel);
const scripts = Array.from(parseXml(readFileSync("out/inspect/packet_template.xml", "utf8")).getElementsByTagName("script")).map((s) => s.textContent ?? "");

test("every rule that does not run carries a verbatim excerpt of at most 400 chars", () => {
  for (const r of model.rules.filter((x) => x.status !== "supported")) {
    const e = r.provenance.excerpt;
    assert.ok(e, r.id);
    assert.ok(e.length <= 400, r.id);
    if (r.provenance.sourceKind === "script") {
      const body = e.endsWith("…") ? e.slice(0, -1) : e;
      assert.ok(scripts.some((s) => s.includes(body)), `${r.id}: excerpt not found verbatim in the template`);
    }
  }
});

test("reviewed rules show their citation as the excerpt", () => {
  const r = model.rules.find((x) => x.id.startsWith("validateForm#validateNames/"))!;
  assert.match(r.provenance.excerpt!, /oAliasIndicator\.rawValue == "N"/);
});
