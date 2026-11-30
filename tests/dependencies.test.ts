// Task 3.3: dependency graph from translated rules.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseModel, type InteractionModel } from "../core/schema.ts";

const model = parseModel(JSON.parse(readFileSync("fixtures/imm5257/interaction_model.json", "utf8")) as InteractionModel);
const P = "form1.Page1.PersonalDetails.";

test("PCRIndicator → every PreviousCOR row field", () => {
  const d = model.dependencies[P + "PCRIndicator"];
  assert.ok(d);
  for (const row of ["Row2", "Row3"]) for (const f of ["Country", "Status", "Other", "FromDate", "ToDate"]) {
    assert.ok(d.includes(`${P}Fragment1.PreviousCOR.${row}.${f}`), `${row}.${f}`);
  }
});

test("a date field → its hidden Yr/MM/DD parts; DOB month → day", () => {
  assert.ok(model.dependencies[P + "CurrentCOR.Row2.FromDate"].includes(P + "CORDates.FromYr"));
  assert.ok(model.dependencies[P + "DOBMonth"].includes(P + "DOBDay"));
});

test("entries are sorted and never list the field itself", () => {
  for (const [k, v] of Object.entries(model.dependencies)) {
    assert.ok(!v.includes(k), k);
    assert.deepEqual(v, [...v].sort());
  }
});
