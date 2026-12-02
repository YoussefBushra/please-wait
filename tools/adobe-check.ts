// Builds the Adobe Reader check pack (docs/adobe-check.md, check 4) in out/adobe-check/:
// IMM 5257 (all pages) and IMM 5645 filled with the fictional fixtures, written by the same
// prepareXfa the browser app uses, checked with verifyFill, plus a README of steps for the person
// doing the check. out/ is gitignored: the filled files contain the official forms.
// Usage: node tools/adobe-check.ts
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sha256Hex } from "../core/provenance.ts";
import { parseModel, type Field, type InteractionModel } from "../core/schema.ts";
import { prepareXfa } from "../plugins/xfa/src/prepare.ts";
import { verifyFill } from "../plugins/xfa/src/verify.ts";

const OUT = "out/adobe-check";
const NOW = new Date(2026, 11, 2, 12, 0, 0);
const json = (p: string) => JSON.parse(readFileSync(p, "utf8"));
const page = (somPath: string) => /\.(?:Page|page)(\d)\./.exec(somPath)?.[1] ?? "1";

interface Form {
  key: string; name: string; pdf: string; model: string; values: Record<string, string>;
  look: string[]; // 10 fields to look at, in form order
  hints: Record<string, string>; // where on the page, for captions the form repeats
}
const v5257 = { ...json("fixtures/imm5257/synthetic_page1.json"), ...json("fixtures/imm5257/synthetic_page2.json"), ...json("fixtures/imm5257/synthetic_page3.json") };
const FORMS: Form[] = [
  {
    key: "imm5257", name: "IMM 5257 E (01-11-2026), all pages", pdf: "fixtures/imm5257/imm5257e.pdf", model: "fixtures/imm5257/interaction_model.json", values: v5257,
    look: [
      "form1.Page1.PersonalDetails.Name.FamilyName", "form1.Page1.PersonalDetails.Name.GivenName", "form1.Page1.PersonalDetails.DOBYear",
      "form1.Page1.PersonalDetails.PlaceBirthCountry", "form1.Page1.MaritalStatus.SectionA.MaritalStatus",
      "form1.Page2.MaritalStatus.SectionA.Passport.PassportNum.PassportNum", "form1.Page2.ContactInformation.contact.AddressRow1.Streetname.Streetname",
      "form1.Page3.DetailsOfVisit.PurposeRow1.HowLongStay.FromDate", "form1.Page3.DetailsOfVisit.Contacts_Row1.Name.Name", "form1.Page3.Occupation.OccupationRow1.Occupation.Occupation",
    ],
    hints: {
      "form1.Page1.PersonalDetails.DOBYear": "date of birth",
      "form1.Page1.PersonalDetails.PlaceBirthCountry": "place of birth",
      "form1.Page2.ContactInformation.contact.AddressRow1.Streetname.Streetname": "mailing address",
      "form1.Page3.DetailsOfVisit.PurposeRow1.HowLongStay.FromDate": "how long you will stay",
      "form1.Page3.DetailsOfVisit.Contacts_Row1.Name.Name": "first person or institution you will visit",
      "form1.Page3.Occupation.OccupationRow1.Occupation.Occupation": "employment, first row",
    },
  },
  {
    key: "imm5645", name: "IMM 5645 E (01-01-2021)", pdf: "fixtures/imm5645/imm5645e.pdf", model: "fixtures/imm5645/interaction_model.json", values: json("fixtures/imm5645/synthetic_values.json"),
    look: [
      "IMM_5645.page1.Subform1.Visitor", "IMM_5645.page1.SectionA.Applicant.AppName", "IMM_5645.page1.SectionA.Applicant.AppDOB",
      "IMM_5645.page1.SectionA.Applicant.AppCOB", "IMM_5645.page1.SectionA.Applicant.ChildMStatus", "IMM_5645.page1.SectionA.Spouse.SpouseName",
      "IMM_5645.page1.SectionA.Mother.MotherName", "IMM_5645.page1.SectionA.SectionAdate", "IMM_5645.page1.SectionB.Child.ChildName", "IMM_5645.page1.SectionC.Child.ChildName",
    ],
    hints: {
      "IMM_5645.page1.Subform1.Visitor": "type of application, top of page",
      "IMM_5645.page1.SectionA.Applicant.AppName": "Section A, applicant row",
      "IMM_5645.page1.SectionA.Applicant.AppDOB": "Section A, applicant row",
      "IMM_5645.page1.SectionA.Applicant.AppCOB": "Section A, applicant row",
      "IMM_5645.page1.SectionA.Applicant.ChildMStatus": "Section A, applicant row",
      "IMM_5645.page1.SectionA.Spouse.SpouseName": "Section A, spouse row",
      "IMM_5645.page1.SectionA.Mother.MotherName": "Section A, mother row",
      "IMM_5645.page1.SectionA.SectionAdate": "date next to the Section A signature",
      "IMM_5645.page1.SectionB.Child.ChildName": "Section B (children), first row",
      "IMM_5645.page1.SectionC.Child.ChildName": "Section C (brothers and sisters), first row",
    },
  },
];

function expected(f: Field, values: Record<string, string>): string {
  const v = values[f.somPath];
  if (f.somPath.endsWith(".DOBYear")) return `${v} / ${values[f.somPath.replace("DOBYear", "DOBMonth")]} / ${values[f.somPath.replace("DOBYear", "DOBDay")]} (year, month, day boxes)`;
  if (f.uiType === "checkButton") return v === f.options?.[0]?.value ? "box is checked" : "box is empty";
  const opt = f.options?.find((o) => o.value === v);
  if (opt) return `"${opt.label}"`;
  return `"${v}"`;
}

mkdirSync(OUT, { recursive: true });
const sections: string[] = [];
const summary: string[] = [];
for (const form of FORMS) {
  const original = new Uint8Array(readFileSync(form.pdf));
  const model = parseModel(json(form.model) as InteractionModel);
  const out = await prepareXfa(original, model, form.values, { now: NOW });
  const want: Record<string, string> = {};
  for (const [k, v] of Object.entries(form.values)) want[model.fields.find((f) => f.somPath === k)!.dataPath] = v;
  const checks = await verifyFill(original, out.pdf, want);
  const bad = [...out.checks, ...checks].filter((c) => !c.ok);
  if (bad.length) throw new Error(`${form.key}: ${JSON.stringify(bad)}`);
  const file = `${form.key}-fictional-filled.pdf`;
  writeFileSync(join(OUT, file), out.pdf);
  writeFileSync(join(OUT, `${form.key}-values.json`), JSON.stringify(form.values, null, 2) + "\n");
  summary.push(`| \`${file}\` | ${form.name} | ${out.pdf.length.toLocaleString("en")} bytes | \`${await sha256Hex(out.pdf)}\` | \`${model.form.sha256}\` | ${Object.keys(form.values).length} answers; ${checks.length} structural checks passed |`);
  const rows = form.look.map((p, i) => {
    const f = model.fields.find((x) => x.somPath === p)!;
    const section = model.sections.find((x) => x.fields.includes(p))?.title ?? "";
    const where = [section, form.hints[p]].filter(Boolean).join("; ");
    return `| ${i + 1} | ${page(p)} | ${where} | ${(f.caption || p.split(".").pop()!).replace(/\|/g, "/").slice(0, 70)} | ${expected(f, form.values)} | |`;
  });
  sections.push(`### ${form.name}: the 10 fields\n\n| # | Page | Where (app section; place on the form) | Field caption | Correct looks like | Seen (✓ / ✗ + what you saw) |\n|---|---|---|---|---|---|\n${rows.join("\n")}`);
}

const doc = readFileSync("docs/adobe-check.md", "utf8");
const OUTCOMES = doc.slice(doc.indexOf("<!-- outcomes:start -->") + 23, doc.indexOf("<!-- outcomes:end -->")).trim();
if (!OUTCOMES.startsWith("### Wording")) throw new Error("docs/adobe-check.md: outcomes section not found");
const readme = `# Adobe Reader check pack (check 4)

Generated ${NOW.toISOString().slice(0, 10)} by \`node tools/adobe-check.ts\`. All answers are fictional
(\`fixtures/imm5257/synthetic_page{1,2,3}.json\`, \`fixtures/imm5645/synthetic_values.json\`). The files
were written by the same code the browser app uses (\`prepareXfa\`) and passed \`verifyFill\`: the
official form's bytes are an untouched prefix, one update is appended, the UR3 usage-rights
signature covers only the original bytes, and every answer reads back from the XFA data.

**These files contain the official IRCC forms. Do not commit, upload or share them.** \`out/\` is gitignored.

| File | Form | Size | SHA-256 of the file | SHA-256 of the blank original | Content |
|---|---|---|---|---|---|
${summary.join("\n")}

## Before you start

1. Use **desktop Adobe Acrobat Reader** (Windows or macOS), not a browser's PDF viewer, Preview or
   Acrobat on a phone. Write down the Reader version (Help → About) and the OS version.
2. Copy the two PDFs somewhere else and open the copies. **Do not save** during the check:
   saving or pressing Validate changes the file, and the results below are about the files as
   generated. If you want to try saving, do it last, on another copy.

## Steps for each file (IMM 5257 first, then IMM 5645)

1. Open the file (File → Open).
2. **Usage rights.** Look at the bar under the toolbar, before you click anything.
   - Correct: no message, or only the blue "This form contains fillable fields" type of bar.
   - Wrong: a message saying the document "has been changed since it was created and use of
     extended features is no longer available" (or any wording about modification or extended
     features). Copy the exact text into the table.
3. **Values.** Go through the 10 fields in the table for that form and fill in the last column.
   Choice lists should show the words in the table, not codes.
4. **Fields still work.** Click into one text field you did not look at, type a letter, then
   Edit → Undo (or delete it). Correct: you can type. Wrong: the field is read-only or Reader
   says the form cannot be filled.
5. **IMM 5257 only: Validate and barcodes.** Press **Validate** (top of page 1, or bottom of
   page 3). What the form's own script does (\`form1.Page1.ButtonsHeader.ValidateButton\`, click):
   it runs \`validateForm.validateCompletedForm()\`; if the form is incomplete it sets the
   "validated" flag to No and hides the barcodes; if complete it shows the barcodes, records the
   validation date and shows a "form complete" message. The fictional answers do not answer
   every question, so messages about missing answers are expected. Write down:
   - every message, word for word, in order (the first is enough if there are many; then say how many);
   - whether any message points to an answer from the table that **is** filled (that would mean a value did not reach the form);
   - whether barcodes appear on page 5 (they should only if Validate reports the form complete).
   IMM 5645 has no Validate button and no barcodes (its only buttons are Save, Print and Reset), so skip this step for it.

${sections.join("\n\n")}

## Results (fill in)

| | IMM 5257 | IMM 5645 |
|---|---|---|
| Reader version / OS | | |
| Usage-rights bar (none / exact text) | | |
| Fields that show the correct value (of 10) | | |
| Fields that can still be typed into (yes / no) | | n/a |
| Validate: messages (verbatim, first one and count) | | n/a |
| Validate: any message about a filled answer? | | n/a |
| Barcodes on page 5 (yes / no) | | n/a |
| Screenshot taken (yes / no) | | |

Send the table back; it goes into \`docs/adobe-check.md\` as check 4 with these file hashes.

## What we may say afterwards

Use exactly the wording for the outcome you observed, per form, in the README, the Kiro
write-up and the video. Nothing else about Adobe Reader is claimed. The same text is in
\`docs/adobe-check.md\`.

${OUTCOMES}
`;
writeFileSync(join(OUT, "README.md"), readme);
console.log(`wrote ${OUT}/: ${FORMS.map((f) => `${f.key}-fictional-filled.pdf`).join(", ")}, README.md`);
