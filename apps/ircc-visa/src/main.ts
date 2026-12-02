// IRCC IMM 5257, all pages (XFA). Configuration only: the UI is core/ui, the writer is the XFA plugin.
import originalBase64 from "virtual:official-pdf";
import { decodeBase64, startRevival } from "../../../core/ui/app.ts";
import "../../../core/ui/style.css";
import modelJson from "../../../fixtures/imm5257/interaction_model.json" with { type: "json" };
import { xfaRuntime } from "../../../plugins/xfa/src/runtime.ts";
// Judge demo shortcut (necropolis-kit K12): the committed fictional answers, nothing else.
import demo1 from "../../../fixtures/imm5257/synthetic_page1.json" with { type: "json" };
import demo2 from "../../../fixtures/imm5257/synthetic_page2.json" with { type: "json" };
import demo3 from "../../../fixtures/imm5257/synthetic_page3.json" with { type: "json" };

startRevival({
  root: document.getElementById("app")!,
  model: modelJson,
  original: decodeBase64(originalBase64), // empty in the hosted build: the user picks their own copy
  plugin: xfaRuntime,
  accept: "application/pdf,.pdf",
  demo: { values: { ...demo1, ...demo2, ...demo3 } },
  welcome: {
    entrance: {
      name: "XFA",
      epitaph: "Adobe LiveCycle forms · deprecated in PDF 2.0 (2017)",
      inscription: "Please wait… If this message is not eventually replaced by the proper contents of the document, your PDF viewer may not be able to display this type of document.",
    },
    eyebrow: "IRCC IMM 5257 · Application for visitor visa",
    title: "Fill the official form on your phone",
    deadMessage: "Please wait… If this message is not eventually replaced by the proper contents of the document, your PDF viewer may not be able to display this type of document.",
    intro: "Answer the whole form here, one section at a time. Your answers are written into IRCC's own PDF, which you then open in Adobe Acrobat Reader on a computer to check and validate.",
    needs: [
      "The official English IMM 5257 PDF (version 01-11-2026)",
      "About 30 minutes",
      "A computer with Adobe Acrobat Reader for the last step",
    ],
    privacy: "Your answers stay in this browser tab. Nothing is uploaded, nothing is stored, and reloading the page clears them.",
    getOriginal: { text: "Download IMM 5257 from canada.ca", url: "https://www.canada.ca/en/immigration-refugees-citizenship/services/application/application-forms-guides/imm5257.html" },
    wrongFile: "That file is not the English IMM 5257 this app was built for (version 01-11-2026). IRCC may have published a newer version, which this app has not been checked against yet.",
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
});
