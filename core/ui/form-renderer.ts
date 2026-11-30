// Mobile-first step-by-step form (design §6.2). State lives in memory only.
import { evaluate, type Evaluation, type ValueMap } from "../rule-engine.ts";
import type { Field, InteractionModel, Rule } from "../schema.ts";
import { controlFor } from "./controls.ts";
import { h } from "./dom.ts";
import { labels } from "./labels.ts";
import type { Step } from "./steps.ts";

export interface FormContext {
  model: InteractionModel;
  steps: Step[];
  values: ValueMap;
  stepIndex: number;
  touched: Set<string>;
  goto(stepIndex: number): void;
  review(): void;
  changed(): void;
}

const DEBOUNCE_MS = 150;

export function renderForm(root: HTMLElement, ctx: FormContext): void {
  const step = ctx.steps[ctx.stepIndex];
  const now = new Date();
  let evaluation = evaluate(ctx.model, ctx.values, { now });
  const issueEls = new Map<string, HTMLElement>();
  const starEls = new Map<string, HTMLElement>();
  const blockEls = new Map<string, { block: HTMLElement; note: HTMLElement }>();

  const refresh = () => {
    evaluation = evaluate(ctx.model, ctx.values, { now: new Date() });
    for (const [somPath, el] of issueEls) {
      const issue = ctx.touched.has(somPath) ? evaluation.issues.find((i) => i.somPath === somPath) : undefined;
      el.textContent = issue ? issue.message : "";
    }
    for (const [somPath, el] of starEls) el.hidden = !evaluation.fieldState[somPath]?.required;
    // Fields the form's rules switch off are hidden; their answers are not exported.
    for (const [somPath, { block, note }] of blockEls) {
      const on = evaluation.fieldState[somPath]?.enabled !== false;
      block.hidden = !on;
      note.hidden = on;
    }
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  const onInput = (somPath: string, value: string) => {
    ctx.values[somPath] = value;
    ctx.touched.add(somPath);
    ctx.changed();
    clearTimeout(timer);
    timer = setTimeout(refresh, DEBOUNCE_MS);
  };
  const onBlur = (somPath: string) => {
    ctx.touched.add(somPath);
    refresh();
  };

  const inputs: HTMLElement[] = [];
  const derived: Field[] = [];
  for (const f of step.fields) {
    const control = controlFor(f);
    if (control.kind === "derived") {
      // Buttons, barcodes and signatures belong to the original software; list only data the form fills.
      if (!["button", "barcode", "signature"].includes(f.uiType)) derived.push(f);
      continue;
    }
    const block = fieldBlock(f, evaluation, ctx, issueEls, starEls, onInput, onBlur);
    const note = h("p", { class: "note off", hidden: true }, `${f.caption || f.somPath.split(".").pop()}: not asked with your current answers.`);
    blockEls.set(f.somPath, { block, note });
    inputs.push(block, note);
  }

  const last = ctx.stepIndex === ctx.steps.length - 1;
  const parts: (Node | null)[] = [
    h("header", { class: "top" },
      h("p", { class: "progress-label" }, `Step ${ctx.stepIndex + 1} of ${ctx.steps.length}`),
      h("progress", { max: ctx.steps.length, value: ctx.stepIndex + 1 }),
      h("h1", {}, step.title),
    ),
    ctx.stepIndex === 0
      ? h("p", { class: "note" }, "Your answers stay in this browser tab and are never sent anywhere. Reloading the page clears them.")
      : null,
    h("main", {}, ...inputs, derivedList(derived)),
    h("nav", { class: "bottom" },
      h("button", { type: "button", class: "secondary", disabled: ctx.stepIndex === 0, onclick: () => ctx.goto(ctx.stepIndex - 1) }, "Back"),
      h("button", { type: "button", class: "primary", onclick: () => (last ? ctx.review() : ctx.goto(ctx.stepIndex + 1)) }, last ? "Review" : "Next"),
    ),
    footer(),
  ];
  root.replaceChildren(...parts.filter((p): p is Node => p !== null));
  refresh();
}

function fieldBlock(
  f: Field,
  evaluation: Evaluation,
  ctx: FormContext,
  issueEls: Map<string, HTMLElement>,
  starEls: Map<string, HTMLElement>,
  onInput: (somPath: string, value: string) => void,
  onBlur: (somPath: string) => void,
): HTMLElement {
  const control = controlFor(f);
  const id = "f-" + f.somPath.replace(/[^A-Za-z0-9]+/g, "-");
  const caption = f.caption || f.somPath.split(".").pop()!;
  const star = h("span", { class: "star", hidden: !evaluation.fieldState[f.somPath]?.required }, "*", h("span", { class: "sr-only" }, " required"));
  starEls.set(f.somPath, star);
  const issue = h("p", { class: "issue", role: "alert" });
  issueEls.set(f.somPath, issue);
  const current = ctx.values[f.somPath] ?? "";

  let input: HTMLElement;
  let label: HTMLElement;
  switch (control.kind) {
    case "text": {
      const el = h("input", {
        id, type: "text", value: current, inputmode: control.inputMode,
        maxlength: control.maxLength ?? undefined, autocomplete: "off",
        oninput: () => onInput(f.somPath, el.value), onblur: () => onBlur(f.somPath),
      });
      input = el;
      label = h("label", { for: id }, caption, " ", star);
      break;
    }
    case "date": {
      const el = h("input", {
        id, type: "date", value: current,
        oninput: () => onInput(f.somPath, el.value), onblur: () => onBlur(f.somPath),
      });
      input = el;
      label = h("label", { for: id }, caption, " ", star);
      break;
    }
    case "select": {
      const el = h("select", { id, onchange: () => { onInput(f.somPath, el.value); onBlur(f.somPath); }, onblur: () => onBlur(f.somPath) },
        h("option", { value: "" }, "Select…"),
        ...control.options.map((o) => h("option", { value: o.value, selected: o.value === current }, o.label)),
      );
      input = el;
      label = h("label", { for: id }, caption, " ", star);
      break;
    }
    case "radio": {
      input = h("div", { class: "radios" }, ...control.options.map((o, i) => {
        const rid = `${id}-${i}`;
        const el = h("input", {
          id: rid, type: "radio", name: id, value: o.value, checked: o.value === current,
          onchange: () => { onInput(f.somPath, o.value); onBlur(f.somPath); },
        });
        return h("label", { class: "radio", for: rid }, el, " ", o.label);
      }));
      label = h("p", { class: "legend" }, caption, " ", star);
      break;
    }
    case "check": {
      const el = h("input", {
        id, type: "checkbox", checked: current === control.on,
        onchange: () => { onInput(f.somPath, el.checked ? control.on : control.off); onBlur(f.somPath); },
      });
      input = h("label", { class: "radio", for: id }, el, " ", caption);
      label = h("span", {}, star);
      break;
    }
    default: {
      input = h("p", { class: "note" }, control.kind === "unavailable" ? control.reason + " This question is left blank." : "");
      label = h("p", { class: "legend" }, caption);
    }
  }
  return h("section", { class: "field" }, label, input, issue, skipNote(ctx.model.rules.filter((r) => r.somPath === f.somPath && r.status !== "supported")));
}

/** ⓘ sheet: every check on this field we did not run, with its citation (R6.6). */
function skipNote(rules: Rule[]): HTMLElement | null {
  if (!rules.length) return null;
  return h("details", { class: "skips" },
    h("summary", {}, `ⓘ ${rules.length} check${rules.length === 1 ? "" : "s"} on this field not run`),
    h("ul", {}, ...rules.map((r) => h("li", {},
      h("strong", {}, r.reason ?? r.status),
      h("div", { class: "cite" }, `${r.somPath} · ${r.eventOrElement} · ${r.provenance.translationMethod} · sha256 ${r.scriptHash.slice(0, 12)}…`),
      r.provenance.excerpt ? h("pre", { class: "excerpt" }, r.provenance.excerpt) : null,
    ))),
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
  return h("footer", {}, labels().footer,
    version ? h("div", { class: "version" }, version) : null);
}
