// Generic boot for a revival app (necropolis-kit K2.4, K6.2): welcome screen, the original file
// (bundled, or chosen by the user and checked against its pinned hash), then the step form and
// review gate.
import type { RuntimePlugin } from "../plugin.ts";
import { applyPrefill, type NotCopiedWhy, type PrefillResult } from "../prefill.ts";
import { sha256Hex } from "../provenance.ts";
import { parseModel, type InteractionModel } from "../schema.ts";
import { h } from "./dom.ts";
import { footer, renderForm, setVersion, type FormContext } from "./form-renderer.ts";
import { initTheme } from "./theme.ts";
import { setLabels, type Labels } from "./labels.ts";
import { renderReview } from "./review-screen.ts";
import { buildSteps } from "./steps.ts";

/** The themed entrance: the dead form as a headstone, and a button that revives it. */
export interface Entrance {
  /** Large name on the stone: the dead format. */
  name: string;
  /** Small line under the name: what it was and when it died. */
  epitaph: string;
  /** Text carved into the stone: what the form shows in today's viewers, if known. */
  inscription?: string;
}

export interface Welcome {
  entrance?: Entrance;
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
  /** Judge demo shortcut (necropolis-kit K12): the committed fictional answers, keyed by path. */
  demo?: { values: Record<string, string> };
}

export const DEMO_BUTTON = "Fill with fictional answers (for judges)";
export const DEMO_NOTE = "The answers are made up, not yours. This shortcut exists so a judge can see the review and the download in under a minute; the review, its checks and the download work exactly as for typed answers.";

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
  initTheme();
  if (c.welcome.entrance) entrance(c, c.welcome.entrance, () => welcome(c, model, bundled));
  else welcome(c, model, bundled);
}

const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Kiroween entrance: a headstone for the dead format. "Revive it" plays a short rising animation
 *  (skipped with reduced motion), then shows the welcome screen. Purely presentational. */
function entrance(c: RevivalConfig, e: Entrance, next: () => void): void {
  const revive = h("button", { type: "button", class: "primary wide revive" }, "Revive it");
  const stone = h("figure", { class: "stone", "aria-label": `Headstone: ${e.name}, ${e.epitaph}` },
    h("p", { class: "rip", "aria-hidden": "true" }, "R.I.P."),
    h("p", { class: "stone-name" }, e.name),
    h("p", { class: "stone-epitaph" }, e.epitaph),
    e.inscription ? h("blockquote", { class: "stone-inscription" }, e.inscription) : "",
  );
  const scene = h("main", { class: "entrance" },
    h("div", { class: "sky", "aria-hidden": "true" }, h("span", { class: "moon" })),
    stone,
    h("div", { class: "ground", "aria-hidden": "true" }),
    h("p", { class: "entrance-line" }, "Some forms never died. Their viewers did."),
    revive,
    h("button", { type: "button", class: "link skip", onclick: next }, "Skip"),
  );
  revive.addEventListener("click", () => {
    if (reducedMotion()) { next(); return; }
    revive.disabled = true;
    scene.classList.add("rising");
    setTimeout(next, 1400);
  });
  c.root.replaceChildren(scene, footer());
  revive.focus();
}

/** Answers copied from another form's filled file (K9), held in memory until the form starts. */
interface Copied { from: string; values: Record<string, string>; paths: Set<string> }

const NOT_COPIED: Record<NotCopiedWhy, string> = {
  "no-match": "your answer has no matching choice on this form",
  "bad-date": "the date there is not complete",
  "too-long": "it is too long for this form",
};

function welcome(c: RevivalConfig, model: InteractionModel, bundled: Uint8Array | null, problem?: string): void {
  const w = c.welcome;
  let copied: Copied | null = null;
  let demo = false;
  const go = (bytes: Uint8Array) => run(c, model, bytes, demo ? null : copied, demo ? c.demo!.values : null);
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
  // Judge demo shortcut (K12): still needs the original (bundled, or chosen and hash-checked),
  // then opens the review with the committed fictional answers. Asks before replacing answers.
  const demoNote = h("p", { class: "note", role: "status" });
  const start = () => {
    demo = true;
    if (bundled) { void go(bundled); return; }
    demoNote.textContent = "Now choose the blank official form. After its check, the review opens with the fictional answers.";
    picker.click();
  };
  const cancelDemo = () => { if (demo) { demo = false; demoNote.textContent = "Judge demo cancelled: your copied answers are kept."; } };
  const ask = () => {
    const n = copied?.paths.size ?? 0;
    if (!n) { start(); return; }
    // Keeping the applicant's answers is the default: it is the primary button and gets focus.
    const keep = h("button", { type: "button", class: "primary wide" }, "Keep my answers");
    const replace = h("button", { type: "button", class: "secondary wide" }, "Replace them with fictional answers");
    const confirm = h("div", { class: "demo-confirm", role: "alertdialog", "aria-label": "Replace your answers?" },
      h("p", {}, `You already have ${n} answer${n === 1 ? "" : "s"} copied from your ${copied!.from}. The judge demo replaces them with fictional answers.`),
      keep, replace);
    keep.addEventListener("click", () => { confirm.remove(); demoNote.textContent = "Your answers are kept."; });
    replace.addEventListener("click", () => { confirm.remove(); copied = null; start(); });
    if (typeof demoBox !== "string") demoBox.append(confirm);
    keep.focus();
  };
  const demoBox: HTMLElement | string = c.demo
    ? h("section", { class: "demo" },
        h("button", { type: "button", class: "secondary wide", onclick: ask }, DEMO_BUTTON),
        h("p", { class: "note" }, DEMO_NOTE),
        demoNote)
    : "";
  const action = bundled
    ? h("button", { type: "button", class: "primary wide", onclick: () => go(bundled) }, "Start")
    : h("div", { class: "pick" },
        w.getOriginal ? h("p", {}, h("a", { href: w.getOriginal.url, rel: "noopener noreferrer", target: "_blank" }, w.getOriginal.text)) : "",
        picker,
        h("label", { class: "button primary wide", for: "original" }, "Choose the file"),
      );
  c.root.replaceChildren(
    h("main", { class: "welcome risen" },
      w.deadMessage && !w.entrance ? h("figure", { class: "dead" },
        h("blockquote", {}, w.deadMessage),
        h("figcaption", {}, "What this form shows in most viewers today")) : "",
      h("p", { class: "eyebrow" }, w.eyebrow),
      h("h1", {}, w.title),
      h("p", { class: "lede" }, w.intro),
      h("h2", {}, "You need"),
      h("ul", { class: "needs" }, ...w.needs.map((n) => h("li", {}, n))),
      h("p", { class: "privacy" }, w.privacy),
      prefillPicker(c, model, (r) => { copied = r; if (r) cancelDemo(); }),
      action,
      status,
      demoBox,
    ),
    footer(),
  );
}

/** Optional: copy answers from the applicant's own filled file of another form (K9.1, K9.6).
 *  Only signed pairs reach the model; nothing is stored or sent. */
function prefillPicker(c: RevivalConfig, model: InteractionModel, set: (r: Copied | null) => void): HTMLElement | string {
  const prefills = model.prefill ?? [];
  const read = c.plugin.readAnswers;
  if (!prefills.length || !read) return "";
  const forms = prefills.map((p) => p.sourceForm).join(" or ");
  const result = h("div", { class: "copied-result", role: "status" });
  const caption = (somPath: string) => model.fields.find((f) => f.somPath === somPath)?.caption || somPath.split(".").pop()!;
  const input = h("input", {
    id: "prefill", type: "file", accept: c.accept, class: "sr-only",
    onchange: async () => {
      const file = input.files?.[0];
      input.value = "";
      if (!file) return;
      const bytes = new Uint8Array(await file.arrayBuffer());
      for (const p of prefills) {
        let r: PrefillResult;
        try {
          r = applyPrefill(p, await read(bytes, p), model);
        } catch {
          continue;
        }
        set({ from: p.sourceForm, values: r.values, paths: new Set(r.copied) });
        result.replaceChildren(
          h("p", {}, `Copied ${r.copied.length} answer${r.copied.length === 1 ? "" : "s"} from your ${p.sourceForm}. You can change them in the form.`),
          r.notCopied.length ? h("p", { class: "note" }, "Not copied:") : "",
          r.notCopied.length ? h("ul", { class: "note" }, ...r.notCopied.map((n) => h("li", {}, `${caption(n.target)}: ${NOT_COPIED[n.why]}`))) : "",
        );
        return;
      }
      set(null);
      result.replaceChildren(h("p", { class: "issue" }, `That file is not a filled ${forms} of the version these answers are mapped from, so nothing was copied.`));
    },
  });
  return h("section", { class: "prefill" },
    h("h2", {}, `Already filled your ${forms}?`),
    h("p", { class: "note" }, `Optional. Choose the PDF you filled and some of your answers are copied here. The file is read in this tab and not kept.`),
    input,
    h("label", { class: "button secondary wide", for: "prefill" }, `Choose my filled ${forms}`),
    result,
  );
}

async function run(c: RevivalConfig, model: InteractionModel, original: Uint8Array, copied: Copied | null = null, demo: Record<string, string> | null = null): Promise<void> {
  const supported = model.rules.filter((r) => r.status === "supported").length;
  setVersion(`${c.plugin.technology} · model ${(await sha256Hex(JSON.stringify(model))).slice(0, 8)} · ${supported} checks run · loaded ${new Date().toLocaleTimeString()}`);
  const steps = buildSteps(model);
  // Copied answers go through the same rules as typed ones; they count as touched so problems show.
  // Demo answers (K12) are treated like typed ones: same rules, same gate, same export.
  const start = demo ?? copied?.values ?? {};
  const state = { values: { ...start } as Record<string, string>, stepIndex: 0, touched: new Set<string>(Object.keys(start)), acknowledged: false };
  const copiedFrom = { form: copied?.from ?? "", paths: copied?.paths ?? new Set<string>() };
  const top = () => window.scrollTo(0, 0);
  const showForm = () => {
    const ctx: FormContext = {
      model, steps, values: state.values, stepIndex: state.stepIndex, touched: state.touched, copied: copiedFrom, demo: !!demo,
      goto: (i) => { state.stepIndex = i; showForm(); top(); },
      review: () => { showReview(); top(); },
      changed: () => { state.acknowledged = false; },
    };
    renderForm(c.root, ctx);
  };
  const showReview = () => renderReview(c.root, {
    model, steps, values: state.values, original, plugin: c.plugin, acknowledged: state.acknowledged, copied: copiedFrom, demo: !!demo,
    edit: (i) => { state.stepIndex = Math.max(0, i); showForm(); top(); },
    setAcknowledged: (v) => { state.acknowledged = v; showReview(); },
  });
  if (demo) showReview();
  else showForm();
}

export function decodeBase64(b64: string): Uint8Array | null {
  if (!b64) return null;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
