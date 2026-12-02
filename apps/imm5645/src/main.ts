// IRCC IMM 5645, Family Information (XFA). Configuration only: the UI is core/ui, the writer is
// the XFA plugin. Onboarded with no new UI or writer code (necropolis-kit K8).
import originalBase64 from "virtual:official-pdf";
import { decodeBase64, startRevival } from "../../../core/ui/app.ts";
import "../../../core/ui/style.css";
import modelJson from "../../../fixtures/imm5645/interaction_model.json" with { type: "json" };
import { xfaRuntime } from "../../../plugins/xfa/src/runtime.ts";
// Judge demo shortcut (necropolis-kit K12): the committed fictional answers, nothing else.
import demoValues from "../../../fixtures/imm5645/synthetic_values.json" with { type: "json" };

// IMM 5645 is a static XFA form: other viewers show its pages (no "Please wait…") but not the
// answers in its XFA data. Our own wording, not canada.ca's (necropolis-kit K11.4).
const WARNING = "Other viewers draw this form's pages, then show every answer empty. Only Adobe reads what is really in it.";

startRevival({
  root: document.getElementById("app")!,
  model: modelJson,
  original: decodeBase64(originalBase64), // empty in the hosted build: the user picks their own copy
  plugin: xfaRuntime,
  accept: "application/pdf,.pdf",
  demo: { values: demoValues },
  welcome: {
    entrance: { name: "XFA", epitaph: "Adobe LiveCycle forms · deprecated in PDF 2.0 (2017)", inscription: WARNING },
    eyebrow: "IRCC IMM 5645 · Family information",
    title: "Fill the official form on your phone",
    deadMessage: WARNING,
    intro: "Answer the form here, one section at a time: you, your spouse, your parents, your children and your siblings. Your answers are written into IRCC's own PDF, which you then open in Adobe Acrobat Reader on a computer to check.",
    needs: [
      "The official English IMM 5645 PDF (version 01-01-2021)",
      "About 15 minutes",
      "A computer with Adobe Acrobat Reader for the last step",
    ],
    privacy: "Your answers stay in this browser tab. Nothing is uploaded, nothing is stored, and reloading the page clears them.",
    getOriginal: { text: "Download IMM 5645 from canada.ca", url: "https://www.canada.ca/en/immigration-refugees-citizenship/services/application/application-forms-guides/imm5645.html" },
    wrongFile: "That file is not the English IMM 5645 this app was built for (version 01-01-2021). IRCC may have published a newer version, which this app has not been checked against yet.",
  },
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
});
