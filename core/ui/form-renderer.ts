// Mobile-first step-by-step form (design §6.2, necropolis-kit K6.3). State lives in memory only.
import { evaluate, type Evaluation, type ValueMap } from "../rule-engine.ts";
import type { Field, InteractionModel, Rule } from "../schema.ts";
import { controlFor } from "./controls.ts";
import { h } from "./dom.ts";
import { labels } from "./labels.ts";
import { setTheme, theme } from "./theme.ts";
import type { Step } from "./steps.ts";

export interface FormContext {
  model: InteractionModel;
  steps: Step[];
  values: ValueMap;
  stepIndex: number;
  touched: Set<string>;
  /** Answers copied from another form (K9.6); an edited answer is no longer marked. */
  copied: CopiedFrom;
  /** Started from the judge demo's fictional answers (K12): a banner says so on every screen. */
  demo?: boolean;
  goto(stepIndex: number): void;
  review(): void;
  changed(): void;
}

export interface CopiedFrom { form: string; paths: Set<string> }

const DEBOUNCE_MS = 150;

/** Stable element id for a field. */
export const fieldId = (somPath: string) => "f-" + somPath.replace(/[^A-Za-z0-9]+/g, "-");

interface Live {
  issue: HTMLElement;
  star: HTMLElement;
  /** Elements that get aria-invalid. */
  controls: HTMLElement[];
  block: HTMLElement;
  note: HTMLElement;
  copied: HTMLElement;
}

export function renderForm(root: HTMLElement, ctx: FormContext): void {
  const step = ctx.steps[ctx.stepIndex];
  let evaluation = evaluate(ctx.model, ctx.values, { now: new Date() });
  const live = new Map<string, Live>();

  const refresh = () => {
    evaluation = evaluate(ctx.model, ctx.values, { now: new Date() });
    for (const [somPath, l] of live) {
      const issue = ctx.touched.has(somPath) ? evaluation.issues.find((i) => i.somPath === somPath) : undefined;
      l.issue.textContent = issue ? issue.message : "";
      for (const c of l.controls) {
        if (issue) c.setAttribute("aria-invalid", "true");
        else c.removeAttribute("aria-invalid");
      }
      l.star.hidden = !evaluation.fieldState[somPath]?.required;
      // Fields the form's rules switch off are hidden; their answers are not exported.
      const on = evaluation.fieldState[somPath]?.enabled !== false;
      l.block.hidden = !on;
      l.note.hidden = on;
    }
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  const onInput = (somPath: string, value: string) => {
    ctx.values[somPath] = value;
    if (ctx.copied.paths.delete(somPath)) live.get(somPath)?.copied.remove();
    ctx.touched.add(somPath);
    ctx.changed();
    clearTimeout(timer);
    timer = setTimeout(refresh, DEBOUNCE_MS);
  };
  const onBlur = (somPath: string) => {
    ctx.touched.add(somPath);
    refresh();
  };

  const blocks: HTMLElement[] = [];
  const derived: Field[] = [];
  for (const f of step.fields) {
    const control = controlFor(f);
    if (control.kind === "derived") {
      // Buttons, barcodes and signatures belong to the original software; list only data the form fills.
      if (!["button", "barcode", "signature"].includes(f.uiType)) derived.push(f);
      continue;
    }
    const l = fieldBlock(f, evaluation, ctx, onInput, onBlur);
    live.set(f.somPath, l);
    blocks.push(l.block, l.note);
  }

  const last = ctx.stepIndex === ctx.steps.length - 1;
  // Width is set through CSSOM: inline style attributes are blocked by the CSP (style-src 'self').
  const fill = h("span", {});
  fill.style.width = `${((ctx.stepIndex + 1) / ctx.steps.length) * 100}%`;
  root.replaceChildren(
    h("header", { class: "banner" },
      h("p", { class: "eyebrow" }, `Section ${ctx.stepIndex + 1} of ${ctx.steps.length}`),
      h("h1", {}, step.title),
      h("div", { class: "ruler", role: "progressbar", "aria-valuemin": 1, "aria-valuemax": ctx.steps.length, "aria-valuenow": ctx.stepIndex + 1, "aria-label": "Progress" },
        fill),
    ),
    h("main", { class: "sheet" }, ctx.demo ? demoBanner() : "", ...blocks, derivedList(derived) ?? ""),
    h("nav", { class: "bottom" },
      h("button", { type: "button", class: "secondary", disabled: ctx.stepIndex === 0, onclick: () => ctx.goto(ctx.stepIndex - 1) }, "Back"),
      h("button", { type: "button", class: "primary", onclick: () => (last ? ctx.review() : ctx.goto(ctx.stepIndex + 1)) }, last ? "Review answers" : "Next section"),
    ),
    footer(),
  );
  refresh();
}

function fieldBlock(
  f: Field,
  evaluation: Evaluation,
  ctx: FormContext,
  onInput: (somPath: string, value: string) => void,
  onBlur: (somPath: string) => void,
): Live {
  const control = controlFor(f);
  const id = fieldId(f.somPath);
  const issueId = `${id}-issue`;
  const caption = f.caption || f.somPath.split(".").pop()!;
  const star = h("span", { class: "star", hidden: !evaluation.fieldState[f.somPath]?.required }, " *", h("span", { class: "sr-only" }, " required"));
  const issue = h("p", { class: "issue", id: issueId, "aria-live": "polite" });
  const current = ctx.values[f.somPath] ?? "";
  const described = { "aria-describedby": issueId };
  const controls: HTMLElement[] = [];

  let body: HTMLElement;
  switch (control.kind) {
    case "text":
    case "date": {
      const el = h("input", {
        id, type: control.kind === "date" ? "date" : "text", value: current, ...described,
        inputmode: control.kind === "text" ? control.inputMode : undefined,
        maxlength: control.kind === "text" ? control.maxLength ?? undefined : undefined, autocomplete: "off",
        oninput: () => onInput(f.somPath, el.value), onblur: () => onBlur(f.somPath),
      });
      controls.push(el);
      body = h("div", { class: "field" }, h("label", { for: id }, caption, star), el, issue);
      break;
    }
    case "select": {
      const el = h("select", { id, ...described, onchange: () => { onInput(f.somPath, el.value); onBlur(f.somPath); }, onblur: () => onBlur(f.somPath) },
        h("option", { value: "" }, "Choose…"),
        ...control.options.map((o) => h("option", { value: o.value, selected: o.value === current }, o.label)),
      );
      controls.push(el);
      body = h("div", { class: "field" }, h("label", { for: id }, caption, star), el, issue);
      break;
    }
    case "radio": {
      const radios = control.options.map((o, i) => {
        const rid = `${id}-${i}`;
        const el = h("input", {
          id: rid, type: "radio", name: id, value: o.value, checked: o.value === current, ...described,
          onchange: () => { onInput(f.somPath, o.value); onBlur(f.somPath); },
        });
        controls.push(el);
        return h("label", { class: "choice", for: rid }, el, h("span", {}, o.label));
      });
      body = h("fieldset", { class: "field" }, h("legend", {}, caption, star), h("div", { class: "choices" }, ...radios), issue);
      break;
    }
    case "check": {
      const el = h("input", {
        id, type: "checkbox", checked: current === control.on, ...described,
        onchange: () => { onInput(f.somPath, el.checked ? control.on : control.off); onBlur(f.somPath); },
      });
      controls.push(el);
      body = h("div", { class: "field" }, h("label", { class: "choice", for: id }, el, h("span", {}, caption, star)), issue);
      break;
    }
    default: {
      body = h("div", { class: "field" }, h("p", { class: "legend" }, caption),
        h("p", { class: "note" }, control.kind === "unavailable" ? `${control.reason} This question is left blank.` : ""));
    }
  }
  const skipped = skipNote(ctx.model.rules.filter((r) => r.somPath === f.somPath && r.status !== "supported"));
  if (skipped) body.append(skipped);
  const copied = h("p", { class: "copied" }, `Copied from your ${ctx.copied.form}`);
  if (ctx.copied.paths.has(f.somPath)) body.insertBefore(copied, issue.parentNode === body ? issue : null);
  const note = h("p", { class: "note off", hidden: true }, `${caption}: not asked with your current answers.`);
  return { issue, star, controls, block: body, note, copied };
}

export function demoBanner(): HTMLElement {
  return h("p", { class: "demo-banner", role: "note" }, DEMO_BANNER_TEXT);
}
const DEMO_BANNER_TEXT = "Fictional answers (judge demo). These are not your answers, and the downloaded file will contain these fictional answers. Reload the page to start again with your own.";

/** Plain explanation of why a check does not run. */
export function plainReason(r: Rule): string {
  return r.status === "needs-review" ? labels().notReviewed : labels().notTranslated;
}

/** Per-field note on checks not run; citations stay behind "Technical details" (K6.4). */
function skipNote(rules: Rule[]): HTMLElement | null {
  if (!rules.length) return null;
  const n = rules.length;
  return h("details", { class: "skips" },
    h("summary", {}, `${n} check${n === 1 ? "" : "s"} from the original form ${n === 1 ? "is" : "are"} not run here`),
    h("ul", {}, ...rules.map((r) => h("li", {}, h("p", {}, plainReason(r)), technical(r)))),
  );
}

export function technical(r: Rule): HTMLElement {
  return h("details", { class: "tech" },
    h("summary", {}, "Technical details"),
    h("dl", {},
      h("dt", {}, "Reason"), h("dd", {}, r.reason ?? r.status),
      h("dt", {}, "Source"), h("dd", {}, `${r.somPath} · ${r.eventOrElement}`),
      h("dt", {}, "Method"), h("dd", {}, r.provenance.translationMethod),
      h("dt", {}, "SHA-256"), h("dd", {}, r.scriptHash),
    ),
    r.provenance.excerpt ? h("pre", { class: "excerpt" }, r.provenance.excerpt) : "",
  );
}

function derivedList(fields: Field[]): HTMLElement | null {
  if (!fields.length) return null;
  return h("details", { class: "derived" },
    h("summary", {}, `Filled in by the form itself (${fields.length})`),
    h("ul", {}, ...fields.map((f) => h("li", {}, f.caption || f.somPath.split(".").pop()!))),
  );
}

let version = "";
/** Shown in the footer so a tester can tell which build and model produced a file. */
export function setVersion(v: string): void {
  version = v;
}

export function footer(): HTMLElement {
  const toggle = h("button", { type: "button", class: "link theme-toggle" }, theme() === "kiroween" ? "Use the plain look" : "Use the Kiroween look");
  toggle.addEventListener("click", () => {
    setTheme(theme() === "kiroween" ? "plain" : "kiroween");
    toggle.textContent = theme() === "kiroween" ? "Use the plain look" : "Use the Kiroween look";
  });
  return h("footer", {}, labels().footer, h("div", {}, toggle), version ? h("div", { class: "version" }, version) : "");
}
