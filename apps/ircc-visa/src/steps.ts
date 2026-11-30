// Pure: groups the model's fields into screens, in template order.
// Titles are the form's own section names as listed in design §6.2; the table only
// groups fields for display and never affects validation or export.
import type { Field, InteractionModel } from "../../../core/schema.ts";

export interface Step {
  id: string;
  title: string;
  fields: Field[];
}

const PREFIX = "form1.Page1.";

const STEP_TABLE: { id: string; title: string; match: RegExp }[] = [
  { id: "application", title: "Application details", match: /^(Header|ButtonsHeader)\.|^PersonalDetails\.(ServiceIn|VisaType)\.|^PersonalDetails\.(UCIClientID|ApplicationValidatedFlag)$/ },
  { id: "names", title: "Name and other names", match: /^PersonalDetails\.(Name|AliasName)\./ },
  { id: "birth", title: "Sex, date and place of birth", match: /^PersonalDetails\.(Sex\.|DOB|PlaceBirth)/ },
  { id: "citizenship", title: "Citizenship and current residence", match: /^PersonalDetails\.(Citizenship|CurrentCOR|CORDates)\./ },
  { id: "previous", title: "Previous residence", match: /^PersonalDetails\.(PCRIndicator$|Fragment1\.)/ },
  { id: "applying", title: "Country where applying", match: /^PersonalDetails\.(SameAsCORIndicator$|CountryWhereApplying\.|CWADates\.)/ },
  { id: "marital", title: "Marital status", match: /^MaritalStatus\./ },
];

/** Every field lands in exactly one step. A field the table does not know goes to a final
 *  "Other fields" step instead of being dropped. */
export function buildSteps(model: InteractionModel): Step[] {
  const steps: Step[] = STEP_TABLE.map((s) => ({ id: s.id, title: s.title, fields: [] }));
  const other: Step = { id: "other", title: "Other fields", fields: [] };
  for (const f of model.fields) {
    const rel = f.somPath.startsWith(PREFIX) ? f.somPath.slice(PREFIX.length) : f.somPath;
    const i = STEP_TABLE.findIndex((s) => s.match.test(rel));
    (i >= 0 ? steps[i] : other).fields.push(f);
  }
  const all = other.fields.length ? [...steps, other] : steps;
  return all.filter((s) => s.fields.length > 0);
}
