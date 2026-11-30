// XFDL (IBM Lotus Forms) demo on a synthetic form. Configuration only: the UI is core/ui, the
// writer is the XFDL plugin. Same core as apps/ircc-visa.
import originalBase64 from "virtual:original-form";
import { decodeBase64, startRevival } from "../../../core/ui/app.ts";
import "../../../core/ui/style.css";
import modelJson from "../../../fixtures/xfdl/interaction_model.json" with { type: "json" };
import { xfdlRuntime } from "../../../plugins/xfdl/src/plugin.ts";

startRevival({
  root: document.getElementById("app")!,
  model: modelJson,
  original: decodeBase64(originalBase64),
  plugin: xfdlRuntime,
  originalName: "the synthetic Equipment Loan Request XFDL form",
  accept: ".xfdl,application/vnd.xfdl",
  labels: {
    fileNoun: "XFDL file",
    nextStep: "The file is the original XFDL form with your answers in its <value> elements.",
    acknowledgement: "I understand some checks were not run (computes, dates, signatures), and that this is a synthetic demo form.",
    aboutFile: "Only the <value> elements of the items you answered are changed; every other byte of the form is kept.",
    footer: "Synthetic demo form written from the W3C XFDL 4.0 Note. Not a real form. Independent open-source project.",
  },
});
