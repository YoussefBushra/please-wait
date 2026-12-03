// The review desk: intake beside a phone preview, the original form rendered large with failed
// fields marked on it, a report grouped by the form's sections, and the write-back. It wraps the
// existing engine (core/rule-engine.ts evaluate), the existing mobile form (core/ui renderForm)
// and the plugin's own prepare; nothing here decides pass or fail. No network, no storage.
import { evaluate, type Evaluation } from "../../../core/rule-engine.ts";
import { sha256Hex } from "../../../core/provenance.ts";
import { h } from "../../../core/ui/dom.ts";
import { plainReason, renderForm, technical, type FormContext } from "../../../core/ui/form-renderer.ts";
import { setLabels } from "../../../core/ui/labels.ts";
import { buildSteps, type Step } from "../../../core/ui/steps.ts";
import type { DeskForm } from "./forms.ts";
import { identify } from "./intake.ts";
import { renderPdf, renderSheet, type RenderedForm } from "./render.ts";
import { buildReport, type Report, type ReportLine } from "./report.ts";

interface Loaded {
  form: DeskForm;
  original: Uint8Array;
  values: Record<string, string>;
  source: string;
  fictional: boolean;
  steps: Step[];
  stepIndex: number;
  touched: Set<string>;
  acknowledged: boolean;
  rendered: RenderedForm | null;
  evaluation: Evaluation;
  report: Report;
  /** Proofreader's keys: the n-th failing field, numbered in report order, on the form and in the report. */
  keys: Map<string, number>;
}

export function startDesk(root: HTMLElement, forms: DeskForm[]): void {
  let state: Loaded | null = null;
  let mode: "desk" | "guided" = "desk";
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;

  const intakeStatus = h("p", { class: "desk-status", role: "status" });
  const formPane = h("div", { class: "desk-form", "aria-label": "The original form" });
  const phone = h("div", { class: "desk-phone-screen" });
  const reportPane = h("section", { class: "desk-report", "aria-label": "Report" });
  const actionPane = h("section", { class: "desk-action", "aria-label": "Write back" });
  const loadedLine = h("p", { class: "desk-loaded" }, "No form loaded.");
  const demoButton = h("button", { type: "button", class: "desk-btn ghost", disabled: true, onclick: () => fillDemo() }, "Fill with fictional answers (for judges)");
  const modeButton = h("button", { type: "button", class: "desk-btn ghost", onclick: () => { mode = mode === "desk" ? "guided" : "desk"; layout(); } }, "Step-by-step mode");

  // ── Intake ──────────────────────────────────────────────────────────────────────────────
  const picker = h("input", { type: "file", id: "desk-file", class: "sr-only", accept: ".pdf,.xfdl,application/pdf", onchange: () => { const f = picker.files?.[0]; picker.value = ""; if (f) void intakeFile(f); } });
  const drop = h("label", { class: "desk-drop", for: "desk-file" },
    h("strong", {}, "Drop a form here"), h("span", {}, "or choose a file: a blank official PDF, or one already filled"));
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); const f = e.dataTransfer?.files[0]; if (f) void intakeFile(f); });
  const picks = h("ul", { class: "desk-picks" }, ...forms.map((f) => h("li", {},
    h("div", {}, h("strong", {}, f.title), h("span", { class: "muted" }, f.technology)),
    f.bundled
      ? h("button", { type: "button", class: "desk-btn small", onclick: () => void load(f, f.bundled!, {}, "built-in synthetic form") }, "Open")
      : h("span", { class: "desk-pick-actions" },
          h("a", { href: f.getOriginal!.url, target: "_blank", rel: "noopener noreferrer" }, "Get the blank PDF"),
          h("button", { type: "button", class: "desk-btn small", onclick: () => picker.click() }, "Choose it")),
  )));

  async function intakeFile(file: File): Promise<void> {
    intakeStatus.textContent = `Checking ${file.name}…`;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const hit = await identify(bytes, forms.map((f) => f.model)).catch(() => null);
    if (!hit) {
      intakeStatus.textContent = `${file.name} is not one of the forms above in the version this desk was built for (checked by SHA-256). An older or newer edition is refused on purpose.`;
      return;
    }
    const form = forms[hit.formIndex];
    const n = Object.keys(hit.values).length;
    await load(form, hit.original, hit.values, hit.filled ? `${file.name}: a filled copy, ${n} answer${n === 1 ? "" : "s"} read from its form data` : `${file.name}: the blank official form`);
  }

  async function load(form: DeskForm, original: Uint8Array, values: Record<string, string>, source: string): Promise<void> {
    setLabels(form.labels);
    intakeStatus.textContent = `Rendering ${form.title}…`;
    state = {
      form, original, values: { ...values }, source, fictional: false, steps: buildSteps(form.model), stepIndex: 0,
      touched: new Set(Object.keys(values)), acknowledged: false, rendered: null,
      evaluation: evaluate(form.model, values, { now: new Date() }), report: buildReport(form.model, evaluate(form.model, values, { now: new Date() })), keys: new Map(),
    };
    // Every rule is shown on load; the blank form's required fields count as checked.
    for (const f of form.model.fields) state.touched.add(f.somPath);
    try {
      state.rendered = form.render === "xfa" ? await renderPdf(formPane, original, { cover: form.cover }) : renderSheet(formPane, form.model);
    } catch (e) {
      formPane.replaceChildren(h("p", { class: "issue" }, `The form could not be rendered here: ${(e as Error).message}`));
    }
    demoButton.disabled = !Object.keys(form.demo).length;
    intakeStatus.textContent = "";
    refresh();
    showPreview();
  }

  function fillDemo(): void {
    if (!state) return;
    const existing = Object.keys(state.values).length;
    if (existing && !confirm(`Replace the ${existing} answers loaded now with the fictional answers?`)) return;
    state.values = { ...state.form.demo };
    state.fictional = true;
    state.acknowledged = false;
    refresh();
    showPreview();
  }

  // ── Refresh: engine → report → marks → values on the render ─────────────────────────────
  function refresh(): void {
    if (!state) return;
    state.evaluation = evaluate(state.form.model, state.values, { now: new Date() });
    state.report = buildReport(state.form.model, state.evaluation);
    state.keys = new Map();
    for (const g of state.report.groups) for (const l of g.lines) if (l.outcome === "fail" && !state.keys.has(l.somPath)) state.keys.set(l.somPath, state.keys.size + 1);
    loadedLine.replaceChildren(h("strong", {}, state.form.title), h("span", {}, ` · ${state.source}${state.fictional ? " · fictional answers (judge demo), not yours" : ""}`),
      h("span", { class: "desk-render-note" }, state.form.render === "sheet" ? "No page renderer for XFDL here: its fields are listed in form order." : state.rendered?.kind === "static" ? "Static XFA, drawn by pdf.js; values are shown over the fields. Government of Canada symbols are covered." : "Drawn by pdf.js from the form's own layout. Its scripts do not run in this view; Government of Canada symbols and the form's scripts-disabled notice are hidden."));
    renderReport(state);
    renderAction(state);
    markForm(state);
  }
  const scheduleRefresh = () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(refresh, 200); };

  function markForm(s: Loaded): void {
    const r = s.rendered;
    if (!r) return;
    r.setValues(s.evaluation.values as Record<string, string>, s.form.model);
    for (const els of r.fields.values()) for (const el of els) { el.classList.remove("desk-fail", "desk-warn"); el.removeAttribute("data-desk-key"); el.removeAttribute("title"); }
    for (const [som, lines] of s.report.failedFields) {
      const err = lines.some((l) => l.severity === "error");
      for (const el of r.fields.get(som) ?? []) {
        el.classList.add(err ? "desk-fail" : "desk-warn");
        el.setAttribute("data-desk-key", String(s.keys.get(som) ?? ""));
        el.title = lines.map((l) => l.explanation).join("\n");
      }
    }
  }

  // ── Report ──────────────────────────────────────────────────────────────────────────────
  function renderReport(s: Loaded): void {
    const r = s.report;
    const marked = [...r.failedFields.keys()].filter((p) => s.rendered?.fields.has(p)).length;
    reportPane.replaceChildren(
      h("header", { class: "desk-summary" },
        h("p", { class: "desk-eyebrow" }, "Report"),
        h("p", { class: "desk-summary-line" },
          h("strong", {}, String(r.total)), " rules taken from the form itself · ",
          h("strong", {}, String(r.run)), " run · ",
          h("strong", {}, String(r.notRun)), " not run · ",
          h("strong", { class: r.failing ? "bad" : "good" }, String(r.failing)), ` failing`),
        h("p", { class: "muted small" }, `${r.errors} error${r.errors === 1 ? "" : "s"} and ${r.warnings} warning${r.warnings === 1 ? "" : "s"}; ${marked} of the failing fields are marked on the form. Rules that do not run are listed with the reason, never counted as a pass.`),
      ),
      ...r.groups.map((g) => h("details", { class: "desk-group", open: g.failures > 0 },
        h("summary", {}, h("span", {}, g.title), h("span", { class: g.failures ? "pill bad" : "pill" }, g.failures ? `${g.failures} failing` : `${g.lines.length} rules`)),
        h("ul", { class: "desk-lines" }, ...g.lines.map((l) => lineEl(s, l))),
      )),
    );
  }

  function lineEl(s: Loaded, l: ReportLine): HTMLElement {
    const label = { pass: "Pass", fail: l.severity === "warning" ? "Warning" : "Fail", "not-run": "Not run" }[l.outcome];
    const caption = s.form.model.fields.find((f) => f.somPath === l.somPath)?.caption?.replace(/\s+/g, " ") || l.somPath.split(".").pop();
    const key = l.outcome === "fail" ? s.keys.get(l.somPath) : undefined;
    return h("li", { class: `desk-line ${l.outcome}${l.severity === "warning" ? " warn" : ""}` },
      h("span", { class: "desk-badge" }, key ? h("span", { class: "desk-key", "aria-label": `mark ${key} on the form` }, String(key)) : "", label),
      h("div", { class: "desk-line-body" },
        l.outcome === "fail"
          ? h("button", { type: "button", class: "desk-link", onclick: () => focusField(s, l.somPath) }, l.explanation)
          : h("span", {}, `${caption} · ${l.rule.ruleType}`),
        l.outcome === "not-run" ? h("p", { class: "muted small" }, plainReason(l.rule)) : "",
        h("p", { class: "desk-cite" }, `${l.rule.somPath} · ${l.rule.eventOrElement} · SHA-256 ${l.rule.scriptHash.slice(0, 12)}…`),
        technical(l.rule),
      ),
    );
  }

  function focusField(s: Loaded, som: string): void {
    const i = s.steps.findIndex((st) => st.fields.some((f) => f.somPath === som));
    if (i >= 0) { s.stepIndex = i; showPreview(); }
    const el = s.rendered?.fields.get(som)?.[0];
    if (el) { el.scrollIntoView({ block: "center", behavior: "smooth" }); el.classList.add("desk-flash"); setTimeout(() => el.classList.remove("desk-flash"), 1600); }
  }

  // ── Write-back ──────────────────────────────────────────────────────────────────────────
  function renderAction(s: Loaded): void {
    const status = h("div", { class: "desk-checks", role: "status" });
    const ack = h("input", { type: "checkbox", id: "desk-ack", checked: s.acknowledged, onchange: () => { s.acknowledged = ack.checked; renderAction(s); } });
    const blocked = s.report.errors > 0 ? `Fix the ${s.report.errors} error${s.report.errors === 1 ? "" : "s"} first.` : !s.acknowledged ? "Tick the box first." : "";
    const button = h("button", { type: "button", class: "desk-btn primary", disabled: !!blocked, onclick: async () => {
      button.disabled = true;
      status.textContent = "Writing back…";
      try {
        const out = await s.form.plugin.prepare(s.original, s.form.model, s.values, { now: new Date() });
        const url = URL.createObjectURL(new Blob([out.bytes.slice()], { type: s.form.plugin.file.mime }));
        const a = h("a", { href: url, download: out.filename }, `Download ${out.filename}`);
        status.replaceChildren(
          h("p", {}, `Written into the original ${s.form.labels.fileNoun}: ${out.bytes.length.toLocaleString("en")} bytes, SHA-256 ${(await sha256Hex(out.bytes)).slice(0, 12)}…. `, a),
          h("ul", { class: "desk-checklist" }, ...out.checks.filter((c) => !c.name.startsWith("datasets ")).map((c) => h("li", { class: c.ok ? "ok" : "bad" }, `${c.ok ? "✓" : "✗"} ${c.name}`))),
          h("p", { class: "muted small" }, `${out.checks.filter((c) => c.name.startsWith("datasets ") && c.ok).length} answers read back from the written file. ${s.form.labels.nextStep}`),
        );
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      } catch (e) {
        status.textContent = `Not written: ${(e as Error).message}`;
      }
      button.disabled = false;
    } }, "Write back into the original and download");
    actionPane.replaceChildren(
      h("p", { class: "desk-eyebrow" }, "Write-back"),
      h("p", { class: "small" }, s.form.labels.aboutFile),
      h("label", { class: "desk-ack", for: "desk-ack" }, ack, h("span", {}, s.form.labels.acknowledgement)),
      button,
      blocked ? h("p", { class: "muted small" }, blocked) : "",
      status,
    );
  }

  // ── Phone preview: the existing mobile form (core/ui), live ─────────────────────────────
  function showPreview(): void {
    if (!state) return;
    const s = state;
    const ctx: FormContext = {
      model: s.form.model, steps: s.steps, values: s.values, stepIndex: s.stepIndex, touched: s.touched,
      copied: { form: "", paths: new Set() }, demo: s.fictional,
      goto: (i) => { s.stepIndex = i; showPreview(); },
      review: () => { reportPane.scrollIntoView({ behavior: "smooth" }); },
      changed: () => { s.acknowledged = false; s.fictional = s.fictional && true; scheduleRefresh(); },
    };
    renderForm(phone, ctx);
  }

  // ── Layout ──────────────────────────────────────────────────────────────────────────────
  function layout(): void {
    modeButton.textContent = mode === "desk" ? "Step-by-step mode" : "Back to the desk";
    root.classList.toggle("guided", mode === "guided");
  }

  root.replaceChildren(
    h("header", { class: "desk-top" },
      h("div", {}, h("p", { class: "desk-brand" }, "PLEASE WAIT…"), h("h1", {}, "Review desk")),
      h("p", { class: "desk-tagline" }, "The original form, its own rules, and what they say about your answers. Nothing leaves this tab."),
      h("div", { class: "desk-top-actions" }, demoButton, modeButton),
    ),
    h("div", { class: "desk-grid" },
      h("aside", { class: "desk-left" },
        h("section", { class: "desk-intake", "aria-label": "Intake" }, h("p", { class: "desk-eyebrow" }, "Intake"), picker, drop, picks, intakeStatus),
        h("section", { class: "desk-phone", "aria-label": "Mobile preview" },
          h("p", { class: "desk-eyebrow" }, "Mobile preview · edit answers here"),
          h("div", { class: "desk-phone-frame" }, phone)),
      ),
      h("main", { class: "desk-center" }, loadedLine, h("div", { class: "desk-form-scroll" }, formPane)),
      h("aside", { class: "desk-right" }, reportPane, actionPane),
    ),
    h("footer", { class: "desk-foot" }, "Independent open-source project. Not affiliated with IRCC, IBM or Adobe. Not legal advice. You are responsible for your answers."),
  );
  phone.replaceChildren(h("p", { class: "muted small desk-phone-empty" }, "Load a form to see it as it appears on a phone."));
  formPane.replaceChildren(h("div", { class: "desk-empty" }, h("p", {}, "Drop a form or pick one on the left."), h("p", { class: "muted" }, "The original renders here, large, with every field that fails one of its rules marked on the form.")));
  reportPane.replaceChildren(h("p", { class: "desk-eyebrow" }, "Report"), h("p", { class: "muted" }, "The rules taken from the form, run against its answers, appear here."));
  layout();
}
