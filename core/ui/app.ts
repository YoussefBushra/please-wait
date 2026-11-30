// Generic boot for a revival app (necropolis-kit K2.4, K6.2): welcome screen, the original file
// (bundled, or chosen by the user and checked against its pinned hash), then the step form and
// review gate.
import type { RuntimePlugin } from "../plugin.ts";
import { sha256Hex } from "../provenance.ts";
import { parseModel, type InteractionModel } from "../schema.ts";
import { h } from "./dom.ts";
import { footer, renderForm, setVersion, type FormContext } from "./form-renderer.ts";
import { setLabels, type Labels } from "./labels.ts";
import { renderReview } from "./review-screen.ts";
import { buildSteps } from "./steps.ts";

export interface Welcome {
  eyebrow: string;
  title: string;
  /** What the original shows in today's viewers, quoted on the welcome screen. */
  deadMessage?: string;
  intro: string;
  /** What the user needs, one item each. */
  needs: string[];
  privacy: string;
  /** Where to get the original when it is not bundled. */
  getOriginal?: { text: string; url: string };
  /** Shown when a chosen file has the wrong hash. */
  wrongFile: string;
}

export interface RevivalConfig {
  root: HTMLElement;
  /** Parsed JSON of the interaction model; validated here. */
  model: unknown;
  /** The bundled original, or null to ask the user for it. */
  original: Uint8Array | null;
  plugin: RuntimePlugin;
  labels: Labels;
  welcome: Welcome;
  /** For the file picker, e.g. "application/pdf,.pdf". */
  accept: string;
}

export async function startRevival(c: RevivalConfig): Promise<void> {
  setLabels(c.labels);
  let model: InteractionModel;
  try {
    model = parseModel(c.model as InteractionModel);
  } catch (e) {
    c.root.replaceChildren(h("main", { class: "sheet" }, h("h1", {}, "This build is broken"),
      h("p", { class: "issue" }, `The form model failed its checks, so nothing will be filled. ${(e as Error).message}`)), footer());
    return;
  }
  const bundled = c.original && (await sha256Hex(c.original)) === model.form.sha256 ? c.original : null;
  welcome(c, model, bundled);
}

function welcome(c: RevivalConfig, model: InteractionModel, bundled: Uint8Array | null, problem?: string): void {
  const w = c.welcome;
  const go = (bytes: Uint8Array) => run(c, model, bytes);
  const status = h("p", { class: "issue", role: "alert" }, problem ?? "");
  const picker = h("input", {
    id: "original", type: "file", accept: c.accept, class: "sr-only",
    onchange: async () => {
      const file = picker.files?.[0];
      if (!file) return;
      const bytes = new Uint8Array(await file.arrayBuffer());
      if ((await sha256Hex(bytes)) === model.form.sha256) await go(bytes);
      else { status.textContent = w.wrongFile; picker.value = ""; }
    },
  });
  const action = bundled
    ? h("button", { type: "button", class: "primary wide", onclick: () => go(bundled) }, "Start")
    : h("div", { class: "pick" },
        w.getOriginal ? h("p", {}, h("a", { href: w.getOriginal.url, rel: "noopener noreferrer", target: "_blank" }, w.getOriginal.text)) : "",
        picker,
        h("label", { class: "button primary wide", for: "original" }, "Choose the file"),
      );
  c.root.replaceChildren(
    h("main", { class: "welcome" },
      w.deadMessage ? h("figure", { class: "dead" },
        h("blockquote", {}, w.deadMessage),
        h("figcaption", {}, "What this form shows in most viewers today")) : "",
      h("p", { class: "eyebrow" }, w.eyebrow),
      h("h1", {}, w.title),
      h("p", { class: "lede" }, w.intro),
      h("h2", {}, "You need"),
      h("ul", { class: "needs" }, ...w.needs.map((n) => h("li", {}, n))),
      h("p", { class: "privacy" }, w.privacy),
      action,
      status,
    ),
    footer(),
  );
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

export function decodeBase64(b64: string): Uint8Array | null {
  if (!b64) return null;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
