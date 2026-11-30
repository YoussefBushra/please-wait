// Generic boot for a revival app (necropolis-kit K2.4): load and check the model, check the
// original file against its pinned hash, then run the step form and review gate.
import type { RuntimePlugin } from "../plugin.ts";
import { sha256Hex } from "../provenance.ts";
import { parseModel, type InteractionModel } from "../schema.ts";
import { h } from "./dom.ts";
import { footer, renderForm, setVersion, type FormContext } from "./form-renderer.ts";
import { setLabels, type Labels } from "./labels.ts";
import { renderReview } from "./review-screen.ts";
import { buildSteps } from "./steps.ts";

export interface RevivalConfig {
  root: HTMLElement;
  /** Parsed JSON of the interaction model; validated here. */
  model: unknown;
  /** The bundled original, or null to ask the user for it. */
  original: Uint8Array | null;
  plugin: RuntimePlugin;
  labels: Labels;
  /** Shown when the bundled original does not match (e.g. "the official form PDF"). */
  originalName: string;
  /** For the file picker, e.g. "application/pdf,.pdf". */
  accept: string;
}

export async function startRevival(c: RevivalConfig): Promise<void> {
  setLabels(c.labels);
  const fatal = (message: string, extra?: HTMLElement) => c.root.replaceChildren(
    h("header", { class: "top" }, h("h1", {}, "Cannot start")),
    h("main", {}, h("p", { class: "issue", role: "alert" }, message), extra),
    footer(),
  );
  let model: InteractionModel;
  try {
    model = parseModel(c.model as InteractionModel);
  } catch (e) {
    fatal(`The form model is invalid, so the app will not start. ${(e as Error).message}`);
    return;
  }
  if (c.original && (await sha256Hex(c.original)) === model.form.sha256) {
    await run(c, model, c.original);
    return;
  }
  const picker = h("input", {
    type: "file", accept: c.accept,
    onchange: async () => {
      const file = picker.files?.[0];
      if (!file) return;
      const bytes = new Uint8Array(await file.arrayBuffer());
      if ((await sha256Hex(bytes)) === model.form.sha256) await run(c, model, bytes);
      else fatal(`That file is not ${c.originalName}, the exact file this app was built for.`, picker);
    },
  });
  fatal(`The bundled copy does not match its pinned hash. Choose your own copy of ${c.originalName}.`, picker);
}

async function run(c: RevivalConfig, model: InteractionModel, original: Uint8Array): Promise<void> {
  const supported = model.rules.filter((r) => r.status === "supported").length;
  setVersion(`${c.plugin.technology} · model ${(await sha256Hex(JSON.stringify(model))).slice(0, 8)} · ${supported} checks run · loaded ${new Date().toLocaleTimeString()}`);
  const steps = buildSteps(model);
  const state = { values: {} as Record<string, string>, stepIndex: 0, touched: new Set<string>(), acknowledged: false };
  const top = () => window.scrollTo(0, 0);
  const showForm = () => {
    const ctx: FormContext = {
      model, steps, values: state.values, stepIndex: state.stepIndex, touched: state.touched,
      goto: (i) => { state.stepIndex = i; showForm(); top(); },
      review: () => { showReview(); top(); },
      changed: () => { state.acknowledged = false; },
    };
    renderForm(c.root, ctx);
  };
  const showReview = () => renderReview(c.root, {
    model, steps, values: state.values, original, plugin: c.plugin, acknowledged: state.acknowledged,
    edit: (i) => { state.stepIndex = Math.max(0, i); showForm(); top(); },
    setAcknowledged: (v) => { state.acknowledged = v; showReview(); },
  });
  showForm();
}

export function decodeBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
