// IRCC IMM 5257 page 1 (XFA). Configuration only: the UI is core/ui, the writer is the XFA plugin.
import officialPdfBase64 from "virtual:official-pdf";
import { decodeBase64, startRevival } from "../../../core/ui/app.ts";
import "../../../core/ui/style.css";
import modelJson from "../../../fixtures/imm5257/interaction_model.json" with { type: "json" };
import { xfaRuntime } from "../../../plugins/xfa/src/runtime.ts";

startRevival({
  root: document.getElementById("app")!,
  model: modelJson,
  original: decodeBase64(officialPdfBase64),
  plugin: xfaRuntime,
  originalName: "the official IMM 5257 PDF (English, 01-11-2026)",
  accept: "application/pdf,.pdf",
  labels: {
    fileNoun: "PDF",
    nextStep: "Next: open it on a computer in Adobe Acrobat Reader and press Validate.",
    acknowledgement: "I understand some checks were not run. Adobe Reader will do its own validation when I press Validate, and I am responsible for my answers.",
    aboutFile: "The PDF is the original official form with your answers written in. Open it on a computer in Adobe Acrobat Reader and press Validate to generate the barcodes.",
    footer: "Independent open-source project. Not affiliated with IRCC. Not legal advice. You are responsible for your answers.",
  },
});
