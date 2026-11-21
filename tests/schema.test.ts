import assert from "node:assert/strict";
import { test } from "node:test";
import type { InteractionModel } from "../core/schema.ts";
import { parseModel } from "../core/schema.ts";

// ── minimal valid model ───────────────────────────────────────────────────────

function minimal(): InteractionModel {
  return {
    form: {
      formName: "Test Form",
      version: "1.0",
      sha256: "a".repeat(64),
      inspectedAt: "2026-11-21T00:00:00Z",
      mappedAt: "2026-11-21T00:00:00Z",
      templateSha256: "b".repeat(64),
      scope: ["form1.Page1"],
      schemaVersion: 1,
    },
    fields: [
      {
        somPath: "form1.Page1.Name.FamilyName",
        dataPath: "form1/Page1/Name/FamilyName",
        uiType: "textEdit",
        caption: "Family name",
        required: true,
        maxChars: 100,
        role: "input",
        section: "name",
        sourceSha256: "c".repeat(64),
      },
    ],
    rules: [
      {
        id: "form1.Page1.Name.FamilyName#nullTest#" + "d".repeat(12) + "#0",
        somPath: "form1.Page1.Name.FamilyName",
        eventOrElement: "nullTest",
        scriptHash: "d".repeat(64),
        status: "supported",
        ruleType: "required",
        severity: "error",
        implementation: { kind: "required", emptyValues: [] },
        provenance: {
          sourceSomPath: "form1.Page1.Name.FamilyName",
          sourceEvent: "nullTest",
          sourceKind: "attribute",
          scriptHash: "d".repeat(64),
          translationMethod: "deterministic",
        },
      },
    ],
    inert: [],
    dependencies: {},
    sections: [{ id: "name", title: "Name", fields: ["form1.Page1.Name.FamilyName"] }],
    overrides: [],
    containers: ["form1"],
  };
}

test("parseModel accepts a minimal valid model and returns it unchanged", () => {
  const m = minimal();
  const out = parseModel(m);
  assert.deepEqual(out, m);
});

// ── rejection cases ───────────────────────────────────────────────────────────

function rejects(mutate: (m: InteractionModel) => void, pattern?: RegExp) {
  const m = minimal();
  mutate(m);
  assert.throws(() => parseModel(m), pattern ?? Error);
}

test("parseModel rejects unknown status", () => {
  rejects((m) => { (m.rules[0] as any).status = "maybe"; }, /status/);
});

test("parseModel rejects unknown ruleType", () => {
  rejects((m) => { (m.rules[0] as any).ruleType = "magic"; }, /ruleType/);
});

test("parseModel rejects unknown implementation kind", () => {
  rejects((m) => { (m.rules[0] as any).implementation = { kind: "unknownKind" }; }, /kind/);
});

test("parseModel requires a reason on every rule that is not supported", () => {
  rejects((m) => { m.rules[0].status = "unsupported"; /* no reason */ }, /reason/);
});

test("parseModel rejects a supported rule without an implementation", () => {
  rejects((m) => { (m.rules[0] as any).implementation = null; }, /implementation/);
});

test("parseModel rejects rules attached to fields the model does not contain", () => {
  rejects((m) => { m.rules[0].somPath = "form1.Page1.Name.MiddleName"; }, /somPath|not a field/i);
});

test("parseModel accepts rules attached to containers", () => {
  const m = minimal(); // containers: ["form1"]
  m.rules[0].somPath = "form1";
  m.rules[0].id = "form1#nullTest#" + "d".repeat(12) + "#0";
  assert.doesNotThrow(() => parseModel(m));
});

test("parseModel rejects non-hex scriptHash", () => {
  rejects((m) => { m.rules[0].scriptHash = "ZZZZ" + "d".repeat(60); }, /scriptHash|hex/i);
});

test("parseModel rejects pattern implementation with a back-reference", () => {
  rejects((m) => {
    m.rules[0].implementation = { kind: "pattern", source: "(a)\\1", flags: "", allowEmpty: true, name: "test" };
  }, /back.?ref|back.?reference/i);
});

test("parseModel rejects pattern source longer than 2 KB", () => {
  rejects((m) => {
    m.rules[0].implementation = { kind: "pattern", source: "a".repeat(2049), flags: "", allowEmpty: true, name: "test" };
  }, /source.*too long|too long/i);
});

test("parseModel rejects unsupported rule without a reason", () => {
  rejects((m) => {
    m.rules[0].status = "needs-review";
    // no reason property
  }, /reason/);
});
