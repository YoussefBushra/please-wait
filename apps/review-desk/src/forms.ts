// The forms the review desk can load. Configuration only: models, plugins, the fictional demo
// answers and the wording each app already uses (copied verbatim; tests/review-desk.test.ts
// checks it still matches apps/*/src/main.ts).
import type { RuntimePlugin } from "../../../core/plugin.ts";
import type { InteractionModel } from "../../../core/schema.ts";
import type { Labels } from "../../../core/ui/labels.ts";
import xfdlBase64 from "virtual:original-form";
import { decodeBase64 } from "../../../core/ui/app.ts";
import m5257 from "../../../fixtures/imm5257/interaction_model.json" with { type: "json" };
import d1 from "../../../fixtures/imm5257/synthetic_page1.json" with { type: "json" };
import d2 from "../../../fixtures/imm5257/synthetic_page2.json" with { type: "json" };
import d3 from "../../../fixtures/imm5257/synthetic_page3.json" with { type: "json" };
import m5645 from "../../../fixtures/imm5645/interaction_model.json" with { type: "json" };
import d5645 from "../../../fixtures/imm5645/synthetic_values.json" with { type: "json" };
import mXfdl from "../../../fixtures/xfdl/interaction_model.json" with { type: "json" };
import { xfaRuntime } from "../../../plugins/xfa/src/runtime.ts";
import { xfdlRuntime } from "../../../plugins/xfdl/src/plugin.ts";

/** A rectangle in millimetres from the page's top-left corner, as the XFA template places drawings. */
export interface CoverRect { page: number; x: number; y: number; w: number; h: number; why: string }

const DEMO_5257: Record<string, string> = { ...d1, ...d2, ...d3 };

export interface DeskForm {
  key: string;
  title: string;
  technology: string;
  model: InteractionModel;
  plugin: RuntimePlugin;
  /** Bundled original (the synthetic XFDL form only; IRCC forms are never bundled). */
  bundled: Uint8Array | null;
  getOriginal?: { text: string; url: string };
  demo: Record<string, string>;
  /**
   * Judge path: the fictional demo answers with deliberate mistakes, so the review opens with
   * something to fix. The engine decides that they fail; tests/review-desk.test.ts checks it.
   */
  judge?: { values: Record<string, string>; mistakes: number };
  /** Short name for buttons and headings. */
  short: string;
  /**
   * Names for fields whose own caption is only a part of a question (YYYY, MM, DD, From, To, or
   * none), used in the review's list and on the sheet. Each is the form's own words: the label
   * the template prints for the group, or the field's own screen-reader text (assist/speak).
   * tests/review-desk.test.ts checks every name against the official template.
   */
  fieldNames?: Record<string, string>;
  labels: Labels;
  render: "xfa" | "sheet";
  /** Static pages: where the template draws Government of Canada symbols, to cover them. */
  cover?: CoverRect[];
}

export const FORMS: DeskForm[] = [
  {
    key: "imm5257", title: "IRCC IMM 5257 · Application for visitor visa", technology: "XFA (Adobe LiveCycle) PDF",
    // Shown as a list of answers in the form's own sections, never as IRCC's pages: pdf.js
    // cannot lay out this dynamic form exactly (owner's decision, 2026-12-03).
    model: m5257 as unknown as InteractionModel, plugin: xfaRuntime, bundled: null, render: "sheet",
    getOriginal: { text: "Download the blank IMM 5257 from canada.ca", url: "https://www.canada.ca/en/immigration-refugees-citizenship/services/application/application-forms-guides/imm5257.html" },
    demo: DEMO_5257, short: "IMM 5257",
    fieldNames: {
      // draw DOB_text "* Date of birth"
      "form1.Page1.PersonalDetails.DOBYear": "Date of birth",
      "form1.Page1.PersonalDetails.DOBMonth": "Date of birth",
      "form1.Page1.PersonalDetails.DOBDay": "Date of birth",
      // draw DOB_text "c) Date of birth" (previous spouse or common-law partner)
      "form1.Page2.MaritalStatus.SectionA.PrevSpouseDOB.DOBYear": "Date of birth",
      "form1.Page2.MaritalStatus.SectionA.PrevSpouseDOB.DOBMonth": "Date of birth",
      "form1.Page2.MaritalStatus.SectionA.PrevSpouseDOB.DOBDay": "Date of birth",
      // assist/speak "… please give the date on which you were married or entered into the common law relationship …"
      "form1.Page1.MaritalStatus.SectionA.DateOfMarriage": "Date on which you were married or entered into the common law relationship",
      // the fields' assist/speak text
      "form1.Page1.PersonalDetails.CurrentCOR.Row2.Country": "Your current country or territory of residence",
      "form1.Page1.PersonalDetails.CurrentCOR.Row2.Status": "Your immigration status in your current country of residence",
      "form1.Page2.MaritalStatus.SectionA.FromDate": "Start date of your previous marriage or common law relationship",
      "form1.Page2.MaritalStatus.SectionA.ToDate.ToDate": "End date of your previous marriage or common law relationship",
      "form1.Page3.DetailsOfVisit.PurposeRow1.HowLongStay.FromDate": "Date of your arrival in Canada",
      "form1.Page3.DetailsOfVisit.PurposeRow1.HowLongStay.ToDate": "Date of your departure from Canada",
      "form1.Page3.Education.Edu_Row1.FromMonth": "Month that you started your highest level of post secondary education",
      "form1.Page3.Education.Edu_Row1.ToMonth": "Month that you completed your highest level of post secondary education",
      "form1.Page3.Occupation.OccupationRow1.FromYear": "Record 1: Year of the start of your current employment or other activity",
      "form1.Page3.Occupation.OccupationRow1.FromMonth": "Record 1: Month of the start of your current employment or other activity",
      "form1.Page3.Occupation.OccupationRow1.ToMonth": "Record 1: Month that you will complete your current employment or other activity",
      "form1.Page3.Occupation.OccupationRow2.FromMonth": "Record 2: Month of the start of your previous employment or other activity",
      "form1.Page3.Occupation.OccupationRow2.ToMonth": "Record 2: Month that you completed your previous employment or other activity",
      "form1.Page3.Occupation.OccupationRow3.FromMonth": "Record 3: Month of the start of your previous employment or other activity",
      "form1.Page3.Occupation.OccupationRow3.ToMonth": "Record 3: Month that you completed your previous employment or other activity",
    },
    judge: {
      // Two typing slips in fictional answers: a digit in the family name, and February 31.
      values: { ...DEMO_5257, "form1.Page1.PersonalDetails.Name.FamilyName": "R2D2", "form1.Page1.PersonalDetails.DOBMonth": "02" },
      mistakes: 2,
    },
    labels: {
      fileNoun: "PDF",
      nextStep: "Next: open it on a computer in Adobe Acrobat Reader and press Validate.",
      acknowledgement: "I understand some checks were not run here. Adobe Reader runs the form's own checks when I press Validate, and I am responsible for my answers.",
      aboutFile: "The PDF is IRCC's original form with your answers written in. Adobe Reader creates the barcodes when you press Validate.",
      footer: "Independent open-source project. Not affiliated with IRCC. Not legal advice. You are responsible for your answers.",
      notTranslated: "The official form checks this; this app does not. Adobe Reader runs it when you press Validate.",
      notReviewed: "Translated from the official form, but not yet reviewed by a person, so it is not run here.",
      skippedIntro: "These come from the official form's own scripts. Adobe Reader runs them when you press Validate.",
    },
  },
  {
    key: "imm5645", title: "IRCC IMM 5645 · Family information", technology: "XFA (Adobe LiveCycle, static) PDF",
    model: m5645 as unknown as InteractionModel, plugin: xfaRuntime, bundled: null, render: "xfa",
    getOriginal: { text: "Download the blank IMM 5645 from canada.ca", url: "https://www.canada.ca/en/immigration-refugees-citizenship/services/application/application-forms-guides/imm5645.html" },
    demo: d5645, short: "IMM 5645",
    // From the template: pageArea frontPage, draws IRCCFIP and CanadaFip (signature and wordmark).
    cover: [
      { page: 1, x: 7.62, y: 7.62, w: 78.74, h: 7.62, why: "IRCC signature and flag, not reproduced" },
      { page: 1, x: 178.308, y: 263.271, w: 30, h: 7.155, why: "Canada wordmark, not reproduced" },
    ],
    labels: {
      fileNoun: "PDF",
      nextStep: "Next: open it on a computer in Adobe Acrobat Reader, check it, then sign it.",
      acknowledgement: "I understand Adobe Reader runs the form's own checks in the PDF itself, and I am responsible for my answers.",
      aboutFile: "Open the downloaded PDF in Adobe Acrobat Reader on a computer. Other PDF viewers, such as macOS Preview, show this form's fields empty even though your answers are in the file. If the fields look empty, you are not in Adobe; do not fill the form again.",
      footer: "Independent open-source project. Not affiliated with IRCC. Not legal advice. You are responsible for your answers.",
      notTranslated: "The official form checks this; this app does not. Adobe Reader runs it in the PDF itself.",
      notReviewed: "Translated from the official form, but not yet reviewed by a person, so it is not run here.",
      skippedIntro: "These come from the official form's own scripts. Adobe Reader runs them in the PDF itself.",
    },
  },
  {
    key: "xfdl", title: "XFDL demo · Equipment loan request (synthetic)", technology: "XFDL (PureEdge / IBM Lotus Forms)",
    model: mXfdl as unknown as InteractionModel, plugin: xfdlRuntime, bundled: decodeBase64(xfdlBase64), render: "sheet",
    demo: {}, short: "XFDL demo",
    labels: {
      fileNoun: "XFDL file",
      nextStep: "It is the original XFDL form with your answers in its <value> elements.",
      acknowledgement: "I understand some checks were not run (computed values, dates, signatures) and that this is a synthetic demo form.",
      aboutFile: "Only the <value> elements of the items you answered change; every other byte of the form is kept.",
      footer: "Synthetic demo form written from the W3C XFDL 4.0 Note. Not a real form. Independent open-source project.",
      notTranslated: "The original form defines this check; this app does not run it.",
      notReviewed: "Translated, but not yet reviewed by a person, so it is not run.",
      skippedIntro: "These come from the form's own format and compute options.",
    },
  },
];
