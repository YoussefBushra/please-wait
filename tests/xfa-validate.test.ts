// The IMM 5257 form's own Validate (validateForm.validateCompletedForm with the open-time
// initialize, calculate and ready scripts) run over the data of a filled PDF, in the node:vm
// simulation of tools/xfa-sim.ts. Under both initialize orders, because Reader's order is not
// known here. Calibrated against Adobe Reader: it must keep reproducing the two failures Reader
// showed on 2026-12-02, and must pass the judge-demo set.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseModel, type InteractionModel } from "../core/schema.ts";
import { prepareXfa } from "../plugins/xfa/src/prepare.ts";
import { validateFilled } from "../tools/xfa-validate.ts";
import { VALUES } from "./helpers/imm-values.ts";

const MODEL = "fixtures/imm5257/interaction_model.json";
const model = parseModel(JSON.parse(readFileSync(MODEL, "utf8")) as InteractionModel);
const ORIGINAL = new Uint8Array(readFileSync("fixtures/imm5257/imm5257e.pdf"));
const NOW = new Date(2026, 11, 2, 12);
const C = "form1.Page2.ContactInformation.contact.";
const fill = async (values: Record<string, string>) => (await prepareXfa(ORIGINAL, model, values, { now: NOW })).pdf;

for (const order of ["pre", "post"] as const) {
  test(`judge-demo set passes the form's own Validate (initialize order ${order})`, async () => {
    const r = await validateFilled(await fill(VALUES), MODEL, order);
    assert.deepEqual(r.errors, [], "the simulation ran every script");
    assert.deepEqual(r.messages, []);
    assert.deepEqual(r.firstFields, []);
    assert.deepEqual(r.requiredEmpty, []);
    assert.equal(r.result, true);
  });
}

test("calibration: a Canada/US telephone is reset by Validate, as Reader did (presence is form state, not data)", async () => {
  const v = { ...VALUES };
  for (const p of ["Phone", "AltPhone"]) { delete v[`${C}PhoneNumbers.${p}.Other`]; delete v[`${C}PhoneNumbers.${p}.IntlNumber.IntlNumber`]; }
  Object.assign(v, { [`${C}PhoneNumbers.Phone.CanadaUS`]: "1", [`${C}PhoneNumbers.Phone.NANumber.AreaCode`]: "613", [`${C}PhoneNumbers.Phone.NANumber.FirstThree`]: "555", [`${C}PhoneNumbers.Phone.NANumber.LastFive`]: "0123",
    [`${C}PhoneNumbers.AltPhone.CanadaUS`]: "1", [`${C}PhoneNumbers.AltPhone.NANumber.AreaCode`]: "613", [`${C}PhoneNumbers.AltPhone.NANumber.FirstThree`]: "555", [`${C}PhoneNumbers.AltPhone.NANumber.LastFive`]: "0187" });
  const r = await validateFilled(await fill(v), MODEL, "pre");
  assert.equal(r.result, false);
  assert.ok(r.messages.some((m) => m.includes("You entered information that is not required")), r.messages.join("\n"));
  assert.ok(r.changes.some((c) => c.field === `${C}PhoneNumbers.Phone.CanadaUS`.slice(0) && c.from === "1" && c.to === "0"));
  assert.ok(r.firstFields.some((f) => f.includes("PhoneNumbers.Phone.CanadaUS")));
});

test("calibration: a Canadian province is cleared when Country initializes before the LOV exists", async () => {
  const v = { ...VALUES, [`${C}AddressRow2.Country.Country`]: "511", [`${C}AddressRow2.ProvinceState.ProvinceState`]: "06", [`${C}AddressRow2.PostalCode.PostalCode`]: "A1A 1A1" };
  const r = await validateFilled(await fill(v), MODEL, "post");
  assert.ok(r.changes.some((c) => c.field === `${C}AddressRow2.ProvinceState.ProvinceState` && c.from === "06" && c.to === null && c.by === "LOVUtils.setDDLFromLOV"));
  assert.ok(r.requiredEmpty.includes(`${C}AddressRow2.ProvinceState.ProvinceState`));
});
