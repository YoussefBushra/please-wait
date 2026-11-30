import officialPdfBase64 from "virtual:official-pdf";
import { parseModel, type InteractionModel } from "../../../core/schema.ts";
import { sha256Hex } from "../../../core/provenance.ts";
import modelJson from "../../../fixtures/imm5257/interaction_model.json" with { type: "json" };
import { h } from "./dom.ts";
import { footer, renderForm, setVersion, type FormContext } from "./form-renderer.ts";
import { renderReview } from "./review-screen.ts";
import { buildSteps } from "./steps.ts";
import "./style.css";

const root = document.getElementById("app")!;

function fatal(message: string, extra?: HTMLElement): void {
  root.replaceChildren(
    h("header", { class: "top" }, h("h1", {}, "Cannot start")),
    h("main", {}, h("p", { class: "issue", role: "alert" }, message), extra),
    footer(),
  );
}

function decodeBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function start(model: InteractionModel, pdf: Uint8Array): Promise<void> {
  const supported = model.rules.filter((r) => r.status === "supported").length;
  setVersion(`Model ${(await sha256Hex(JSON.stringify(model))).slice(0, 8)} · ${supported} checks run · loaded ${new Date().toLocaleTimeString()}`);
  const steps = buildSteps(model);
  const state = { values: {} as Record<string, string>, stepIndex: 0, touched: new Set<string>(), acknowledged: false };

  const showForm = () => {
    const ctx: FormContext = {
      model, steps, values: state.values, stepIndex: state.stepIndex, touched: state.touched,
      goto: (i) => { state.stepIndex = i; showForm(); window.scrollTo(0, 0); },
      review: () => { showReview(); window.scrollTo(0, 0); },
      changed: () => { state.acknowledged = false; },
    };
    renderForm(root, ctx);
  };
  const showReview = () => renderReview(root, {
    model, steps, values: state.values, pdf, acknowledged: state.acknowledged,
    edit: (i) => { state.stepIndex = Math.max(0, i); showForm(); window.scrollTo(0, 0); },
    setAcknowledged: (v) => { state.acknowledged = v; showReview(); },
  });
  showForm();
}

async function boot(): Promise<void> {
  let model: InteractionModel;
  try {
    model = parseModel(modelJson as unknown as InteractionModel);
  } catch (e) {
    fatal(`The form model is invalid, so the app will not start. ${(e as Error).message}`);
    return;
  }
  const pdf = decodeBase64(officialPdfBase64);
  if ((await sha256Hex(pdf)) === model.form.sha256) {
    await start(model, pdf);
    return;
  }
  const picker = h("input", {
    type: "file", accept: "application/pdf",
    onchange: async () => {
      const file = picker.files?.[0];
      if (!file) return;
      const bytes = new Uint8Array(await file.arrayBuffer());
      if ((await sha256Hex(bytes)) === model.form.sha256) await start(model, bytes);
      else fatal("That file is not the official IMM 5257 this app was built for. Download the original from IRCC and try again.", picker);
    },
  });
  fatal("The bundled copy of the official form does not match its pinned hash. Choose your own copy of the official IMM 5257 PDF.", picker);
}

boot();
