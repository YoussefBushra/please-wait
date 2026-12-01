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
  accept: ".xfdl,application/vnd.xfdl",
  welcome: {
    entrance: {
      name: "XFDL",
      epitaph: "PureEdge / IBM Lotus Forms · its viewer is no longer developed",
    },
    eyebrow: "XFDL · IBM Lotus Forms · synthetic demo",
    title: "The same kit, a different dead format",
    intro: "XFDL forms needed the IBM Forms Viewer, which IBM no longer develops. This demo form was written from the public W3C XFDL 4.0 Note; it is not a real form. Fill it here and get the original XFDL back with your answers in it.",
    needs: ["Nothing: the demo form is included", "About 2 minutes"],
    privacy: "Your answers stay in this browser tab. Nothing is uploaded or stored.",
    wrongFile: "That file is not the synthetic Equipment Loan Request form this demo was built for.",
  },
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
});
