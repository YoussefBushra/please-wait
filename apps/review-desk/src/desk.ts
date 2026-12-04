// plz wait (PLEASE WAIT…) as one product: start → fill (the existing mobile form, core/ui renderForm) →
// review (this desk: one number, then sections, then rules, then citations, with failures marked
// in the answers) → write back into the original and download. It wraps the existing engine
// (core/rule-engine.ts evaluate), the report (report.ts) and the plugin's own prepare; nothing
// here decides pass or fail. No network, no storage: answers live in this object until the tab
// closes.
import { evaluate, type Evaluation } from "../../../core/rule-engine.ts";
import type { Field, Rule } from "../../../core/schema.ts";
import { controlFor } from "../../../core/ui/controls.ts";
import { sha256Hex } from "../../../core/provenance.ts";
import { DEMO_BUTTON } from "../../../core/ui/app.ts";
import { h } from "../../../core/ui/dom.ts";
import { demoBanner, fieldId, plainReason, renderForm, technical, type FormContext } from "../../../core/ui/form-renderer.ts";
import { setLabels } from "../../../core/ui/labels.ts";
import { buildSteps, type Step } from "../../../core/ui/steps.ts";
import type { DeskForm } from "./forms.ts";
import { identify, readValues } from "./intake.ts";
import { buildReport, type Report, type ReportLine } from "./report.ts";

type View = "start" | "fill" | "review";

interface Written { url: string; bytes: Uint8Array; filename: string; size: number; hash: string; checks: { name: string; ok: boolean }[] }

interface Session {
  form: DeskForm;
  /** The original file, or null until the user adds it (IRCC forms are never bundled). */
  original: Uint8Array | null;
  values: Record<string, string>;
  fictional: boolean;
  steps: Step[];
  stepIndex: number;
  touched: Set<string>;
  acknowledged: boolean;
  report: Report;
  /** Proofreader's keys: the n-th failing field in report order, in the answers and in the list. */
  keys: Map<string, number>;
  written: Written | null;
  /** The section shown as the review's hero: the last one fixed, else the first that needs you. */
  heroStep?: number;
  /** After the write-back: the answers read from the written PDF's own data. */
  readBack?: Record<string, string>;
}

/** Plain names for the kinds of rule the map verb produces. */
const RULE_KIND: Record<string, string> = {
  required: "Must be answered",
  picture: "Format",
  format: "Allowed characters",
  "cross-field": "Depends on other answers",
  range: "Allowed range",
  calculate: "Filled in by the form",
};

const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
/** An answer as the person chose it: an option's label, not its stored code. */
function shownValue(f: Field, v: string): string {
  if (f.uiType === "checkButton") return v === f.options?.[0]?.value ? "Ticked" : "Not ticked";
  return f.options?.find((o) => o.value === v)?.label ?? v;
}

/** The field's name for the list and the badge: the form's own name for a part-caption field, else its caption. */
const nameOf = (s: Session, som: string) => s.form.fieldNames?.[som] ?? captionOf(s, som);

const captionOf = (s: Session, som: string) =>
  s.form.model.fields.find((f) => f.somPath === som)?.caption?.replace(/\s+/g, " ").trim() || som.split(".").pop()!;

/** Re-checks whether the phone's sticky count would cover a heading; set by each review paint. */
let placePill: (() => void) | null = null;
let pillFrame = 0;
if (typeof window !== "undefined") {
  window.addEventListener("scroll", () => {
    if (!pillFrame) pillFrame = requestAnimationFrame(() => { pillFrame = 0; placePill?.(); });
  }, { passive: true });
}

export function startDesk(root: HTMLElement, forms: DeskForm[]): void {
  let view: View = "start";
  let s: Session | null = null;
  let notice = "";
  const hero = forms[0];

  const picker = h("input", {
    type: "file", id: "desk-file", class: "sr-only", accept: ".pdf,.xfdl,application/pdf", tabindex: -1, "aria-hidden": "true",
    onchange: () => { const f = picker.files?.[0]; picker.value = ""; if (f) void intakeFile(f); },
  });
  document.body.append(picker);
  const choose = () => picker.click();

  // ── Sessions ────────────────────────────────────────────────────────────────────────────
  function open(form: DeskForm, original: Uint8Array | null, values: Record<string, string>, fictional: boolean): Session {
    setLabels(form.labels);
    const next: Session = {
      form, original, values: { ...values }, fictional, steps: buildSteps(form.model), stepIndex: 0,
      touched: new Set(Object.keys(values)), acknowledged: false, report: buildReport(form.model, evaluate(form.model, values, { now: new Date() })),
      keys: new Map(), written: null,
    };
    s = next;
    notice = "";
    return next;
  }

  function startFilling(form: DeskForm): void {
    open(form, form.bundled, {}, false);
    go("fill");
  }

  function judge(form: DeskForm): void {
    const ses = open(form, form.bundled, form.judge?.values ?? form.demo, true);
    for (const f of form.model.fields) ses.touched.add(f.somPath);
    go("review");
  }

  async function intakeFile(file: File): Promise<void> {
    notice = `Checking ${file.name}…`;
    paint();
    const bytes = new Uint8Array(await file.arrayBuffer());
    const hit = await identify(bytes, forms.map((f) => f.model)).catch(() => null);
    if (!hit) {
      const names = forms.filter((f) => !f.bundled).map((f) => f.short).join(" or ");
      notice = `${file.name} is not the ${names} this site was built for. Each form is matched to one published version by its SHA-256, so an older or newer edition is refused on purpose.`;
      paint();
      return;
    }
    const form = forms[hit.formIndex];
    // The blank original for answers already typed here (or the judge's fictional answers): keep them.
    if (s && s.form === form && !hit.filled && view !== "start") {
      s.original = hit.original;
      s.written = null;
      s.readBack = undefined;
      notice = "";
      paint();
      return;
    }
    const ses = open(form, hit.original, hit.values, false);
    if (hit.filled) {
      for (const f of form.model.fields) ses.touched.add(f.somPath);
      go("review");
    } else go("fill");
  }

  function go(next: View): void {
    view = next;
    paint();
    window.scrollTo({ top: 0 });
  }

  function startOver(): void {
    if (s && Object.keys(s.values).length && !s.fictional && !confirm("Start over? The answers typed here are cleared; nothing was saved.")) return;
    if (s?.written) URL.revokeObjectURL(s.written.url);
    s = null;
    notice = "";
    go("start");
  }

  /** Opens the step-by-step form at the section that holds the field, with the field focused. */
  function fix(som: string): void {
    if (!s) return;
    const i = s.steps.findIndex((st) => st.fields.some((f) => f.somPath === som));
    if (i < 0) return;
    s.stepIndex = i;
    s.heroStep = i;
    for (const f of s.steps[i].fields) s.touched.add(f.somPath);
    go("fill");
    const el = document.getElementById(fieldId(som)) ?? document.getElementById(`${fieldId(som)}-0`);
    if (el) { el.scrollIntoView({ block: "center" }); el.focus({ preventScroll: true }); }
  }

  // ── Paint ───────────────────────────────────────────────────────────────────────────────
  function paint(): void {
    root.dataset.view = view;
    placePill = null;
    if (view === "start" || !s) return paintStart();
    if (view === "fill") return paintFill(s);
    return paintReview(s);
  }

  function topBar(ses: Session | null): HTMLElement {
    const stage = view === "fill" ? 0 : view === "review" ? (ses?.written ? 2 : 1) : -1;
    const stages = ["Fill", "Review", "Download"];
    return h("header", { class: "pw-top" },
      h("button", { type: "button", class: "pw-brand", onclick: startOver, "aria-label": "plz wait, start over" }, "plz wait"),
      ses ? h("ol", { class: "pw-stages", "aria-label": "Where you are" }, ...stages.map((name, i) =>
        h("li", { class: i < stage ? "done" : i === stage ? "now" : "", "aria-current": i === stage ? "step" : undefined }, name))) : "",
      ses ? h("p", { class: "pw-formname" }, ses.form.short) : "",
    );
  }

  function paintStart(): void {
    const others = forms.slice(1);
    root.replaceChildren(
      topBar(null),
      h("main", { class: "pw-start pw-column" },
        h("figure", { class: "dead" },
          h("blockquote", {}, "Please wait… If this message is not eventually replaced by the proper contents of the document, your PDF viewer may not be able to display this type of document."),
          h("figcaption", {}, `What ${hero.short} shows in most PDF viewers, phones included.`)),
        h("p", { class: "pw-eyebrow" }, "IRCC IMM 5257 · Application for visitor visa"),
        h("h1", {}, "Fill the official form on your phone"),
        h("p", { class: "lede" }, "Answer the whole form here, one section at a time. Your answers are written into IRCC's own PDF, which you then open in Adobe Acrobat Reader on a computer to check and validate."),
        h("button", { type: "button", id: "start-fill", class: "primary wide", onclick: () => startFilling(hero) }, `Start filling ${hero.short}`),
        h("p", { class: "pw-hint" }, "You add the blank PDF from canada.ca at the end, when your answers are written into it."),
        h("section", { class: "pw-judge", "aria-labelledby": "judge-h" },
          h("h2", { id: "judge-h" }, "Judging this project?"),
          h("p", {}, `Opens the review with made-up answers that contain ${hero.judge?.mistakes ?? 0} deliberate mistakes: see them marked in your answers, fix them, and watch the checks pass. Nothing to download first; only writing the PDF at the end needs the blank form from canada.ca.`),
          h("button", { type: "button", id: "judge", class: "secondary wide", onclick: () => judge(hero) }, DEMO_BUTTON)),
        h("section", { class: "pw-have" },
          h("h2", {}, "Already have the PDF?"),
          dropZone(),
          notice ? h("p", { class: "pw-notice", role: "status" }, notice) : "",
          hero.getOriginal ? h("a", { class: "pw-get", href: hero.getOriginal.url, target: "_blank", rel: "noopener noreferrer" }, hero.getOriginal.text) : ""),
        h("section", { class: "pw-others" },
          h("h2", {}, "Other revived forms"),
          h("ul", {}, ...others.map((f) => h("li", {},
            h("button", { type: "button", class: "pw-other", onclick: () => startFilling(f) },
              h("strong", {}, f.title), h("span", {}, f.technology))))),
        ),
        h("section", { class: "pw-about", "aria-labelledby": "about-h" },
          h("h2", { id: "about-h" }, "About this project"),
          h("ul", {},
            h("li", {}, h("a", { href: "./kit/" }, "The revival kit: every form, and how it works")),
            h("li", {}, h("a", { href: "https://github.com/youssefbushra/please-wait", rel: "noopener noreferrer" }, "Source code on GitHub")),
            h("li", {}, h("a", { href: "https://github.com/youssefbushra/please-wait/blob/main/docs/KIRO_WRITEUP.md", rel: "noopener noreferrer" }, "How Kiro was used")),
            h("li", {}, h("a", { href: "https://youtu.be/89ziIIwVW50", rel: "noopener noreferrer" }, "Demo video")))),
        h("p", { class: "privacy" }, "Your answers stay in this browser tab. Nothing is uploaded, nothing is stored, and reloading the page clears them."),
      ),
      foot(),
    );
  }

  function dropZone(): HTMLElement {
    const zone = h("button", { type: "button", class: "pw-drop", onclick: choose },
      h("strong", {}, "Choose the PDF"), h("span", {}, "or drop it here: blank, or one you filled before"));
    zone.addEventListener("dragover", (e) => { e.preventDefault(); zone.classList.add("over"); });
    zone.addEventListener("dragleave", () => zone.classList.remove("over"));
    zone.addEventListener("drop", (e) => { e.preventDefault(); zone.classList.remove("over"); const f = e.dataTransfer?.files[0]; if (f) void intakeFile(f); });
    return zone;
  }

  // ── Fill: the existing mobile form ──────────────────────────────────────────────────────
  function paintFill(ses: Session): void {
    const screen = h("div", { class: "pw-screen" });
    const left = h("span", { class: "pw-left" });
    const updateLeft = () => {
      const n = buildReport(ses.form.model, evaluate(ses.form.model, ses.values, { now: new Date() })).failedFields.size;
      left.textContent = n ? `${plural(n, "field")} need${n === 1 ? "s" : ""} you` : "Nothing needs you";
      left.classList.toggle("clear", n === 0);
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ctx: FormContext = {
      model: ses.form.model, steps: ses.steps, values: ses.values, stepIndex: ses.stepIndex, touched: ses.touched,
      copied: { form: "", paths: new Set() }, demo: ses.fictional,
      goto: (i) => { ses.stepIndex = i; paintFill(ses); window.scrollTo({ top: 0 }); },
      review: () => go("review"),
      changed: () => {
        ses.acknowledged = false;
        if (ses.written) { URL.revokeObjectURL(ses.written.url); ses.written = null; ses.readBack = undefined; }
        clearTimeout(timer);
        timer = setTimeout(updateLeft, 250);
      },
    };
    renderForm(screen, ctx);
    updateLeft();
    root.replaceChildren(
      topBar(ses),
      h("div", { class: "pw-fillbar pw-column" }, left,
        h("button", { type: "button", id: "to-review", class: "pw-toreview", onclick: () => go("review") }, "Review answers")),
      h("div", { class: "pw-fill pw-column" }, screen),
    );
  }

  // ── Review ──────────────────────────────────────────────────────────────────────────────
  // One loud number (fields with an error: exactly what blocks the download), the rules that ran
  // as proof, the rules that did not run, dimmed. The current section of the form as the hero,
  // with its failing fields outlined and numbered like the list. Everything from the engine.
  function paintReview(ses: Session): void {
    const ev = evaluate(ses.form.model, ses.values, { now: new Date() });
    ses.report = buildReport(ses.form.model, ev);
    const errorField = (som: string) => ses.report.failedFields.get(som)!.some((l) => l.severity === "error");
    const order = [...new Set(ses.report.groups.flatMap((g) => g.lines.filter((l) => l.outcome === "fail").map((l) => l.somPath)))];
    ses.keys = new Map([...order.filter(errorField), ...order.filter((p) => !errorField(p))].map((p, i) => [p, i + 1]));
    const need = order.filter(errorField).length;
    const values = ses.readBack ?? (ev.values as Record<string, string>);
    const first = [...ses.keys.keys()][0];
    const stepOf = (som: string) => ses.steps.findIndex((st) => st.fields.some((f) => f.somPath === som));
    const heroStep = ses.heroStep ?? (first ? Math.max(0, stepOf(first)) : 0);

    const counts = countBlock(ses, need);
    const pill = h("p", { class: "pw-pill", "aria-hidden": "true", hidden: need === 0 }, h("span", {}, h("strong", {}, String(need)), " need you"));
    root.replaceChildren(
      topBar(ses),
      h("main", { class: "pw-review" },
        pill,
        counts,
        heroSheet(ses, heroStep, values, ev.fieldState),
        h("section", { class: "pw-panel pw-listpanel", "aria-label": "What needs you" }, needList(ses, need), download(ses, need), allRules(ses)),
      ),
      foot(),
    );
    // The pill steps aside while a heading of the review passes under it, so it never covers one.
    placePill = () => {
      const band = pill.firstElementChild!.getBoundingClientRect();
      const covered = Array.from(root.querySelectorAll(".pw-review h1, .pw-review h2, .pw-sheet-head p")).some((el) => {
        const r = el.getBoundingClientRect();
        return r.height > 0 && r.bottom > band.top - 6 && r.top < band.bottom + 6;
      });
      pill.classList.toggle("yield", covered);
    };
    placePill();
    // The pill only shows once the big count has scrolled away (phone layout).
    if (typeof IntersectionObserver === "function" && need) {
      const io = new IntersectionObserver(([e]) => pill.classList.toggle("on", !e.isIntersecting), { rootMargin: "-56px 0px 0px 0px" });
      io.observe(counts.querySelector(".pw-count")!);
    }
  }

  function countBlock(ses: Session, need: number): HTMLElement {
    const r = ses.report;
    const rules = ses.form.model.rules;
    const untranslated = rules.filter((x) => x.status === "unsupported").length;
    const unreviewed = rules.filter((x) => x.status === "needs-review").length;
    return h("section", { class: "pw-panel pw-counts", "aria-label": "Before you download" },
      ses.fictional ? demoBanner() : "",
      ses.fictional && ses.form.judge ? h("p", { class: "pw-judgenote" }, `These fictional answers started with ${plural(ses.form.judge.mistakes, "deliberate mistake")}.`) : "",
      h("p", { class: "pw-eyebrow" }, "Before you download"),
      h("h1", { class: "pw-title" }, "Review your answers"),
      h("p", { class: `pw-need${need ? "" : " zero"}` }, h("span", { class: "pw-count" }, String(need)), h("span", { class: "pw-need-label" }, " need you")),
      h("p", { class: "pw-needsub" }, ses.written ? ses.form.labels.nextStep
        : need ? `${need === 1 ? "This answer is" : "These answers are"} numbered in the list below and on the form. Go to each one to fix it.`
        : "Every check that runs here passes."),
      h("div", { class: "pw-ran" },
        h("p", {}, h("strong", { class: "pw-ran-n" }, String(r.run)), " ran"),
        h("p", { class: "pw-qual" }, `of the ${r.total} rules taken from the form`)),
      h("div", { class: "pw-notrun" },
        h("p", {}, h("strong", {}, String(r.notRun)), " not run"),
        r.notRun === 0 ? "" : h("details", { class: "pw-why" },
          h("summary", {}, "Why they are not run"),
          h("ul", {},
            untranslated ? h("li", {}, h("strong", {}, String(untranslated)), ` · ${ses.form.labels.notTranslated}`) : "",
            unreviewed ? h("li", {}, h("strong", {}, String(unreviewed)), ` · ${ses.form.labels.notReviewed}`) : ""))),
    );
  }

  /** The current section of the form, drawn as a sheet from the form's own captions and order. */
  function heroSheet(ses: Session, step: number, values: Record<string, string>, state: Evaluation["fieldState"]): HTMLElement {
    const st = ses.steps[step];
    const bar = h("span", {});
    bar.style.width = `${((step + 1) / ses.steps.length) * 100}%`;
    const shown = st.fields.filter((f) => controlFor(f).kind !== "derived");
    const here = shown.filter((f) => ses.keys.has(f.somPath)).length;
    const elsewhere = ses.keys.size - here;
    return h("section", { class: "pw-hero", "aria-label": `Section ${step + 1} of ${ses.steps.length}: ${st.title}` },
      h("div", { class: "pw-sheet desk-sheet" },
        h("header", { class: "pw-sheet-head" },
          h("p", {}, `Section ${step + 1} of ${ses.steps.length}`),
          h("h2", {}, st.title),
          h("div", { class: "pw-progress", "aria-hidden": "true" }, bar)),
        ...shown.map((f) => fieldCard(ses, f, values, state[f.somPath]?.enabled !== false)),
      ),
      h("p", { class: "pw-herofoot" }, ses.written && ses.readBack
        ? `This section as read back from the ${ses.form.labels.fileNoun} you downloaded.`
        : `This section as you answered it, not editable here.${here ? " Tap a numbered answer to fix it." : ""}${elsewhere ? ` ${elsewhere === 1 ? "The other answer that needs you is" : `The other ${elsewhere} are`} in the list.` : ""}`),
    );
  }

  function fieldCard(ses: Session, f: Field, values: Record<string, string>, asked: boolean): HTMLElement {
    const key = ses.keys.get(f.somPath);
    const lines = ses.report.failedFields.get(f.somPath) ?? [];
    const v = values[f.somPath] ?? "";
    const name = nameOf(ses, f.somPath);
    const caption = captionOf(ses, f.somPath);
    // A part-caption field that needs you is labelled by its field name, with the part beside it.
    const label = key && name !== caption
      ? h("span", { class: "desk-sheet-label" }, name, h("span", { class: "pw-part" }, ` · ${caption}`))
      : h("span", { class: "desk-sheet-label" }, caption);
    if (!key && !v) {
      // A blank answer is quiet: muted, smaller, never amber. The form's own rules say whether it was asked.
      return h("div", { class: "desk-sheet-row quiet" }, h("span", { class: "desk-sheet-label" }, caption),
        h("span", { class: "desk-sheet-value empty" }, asked ? "Not answered" : "Not asked with your current answers"));
    }
    const body = [
      label,
      h("span", { class: `desk-sheet-value${v ? "" : " empty"}` }, v ? shownValue(f, v) : "Not answered"),
      ...lines.map((l) => h("span", { class: "pw-cardmsg" }, l.message)),
    ];
    if (!key) return h("div", { class: "desk-sheet-row" }, ...body);
    return h("button", { type: "button", class: "desk-sheet-row need", "data-desk-key": String(key), "data-desk-som": f.somPath, onclick: () => fix(f.somPath),
      "aria-label": `${key}. ${name}: ${lines.map((l) => l.message).join(". ")}. Go to field.` },
      h("span", { class: "desk-key", "aria-hidden": "true" }, String(key)), ...body);
  }

  function needList(ses: Session, need: number): HTMLElement {
    const lines = [...ses.keys.keys()].map((som) => ses.report.failedFields.get(som)!);
    const item = (ls: ReportLine[]) => {
      const som = ls[0].somPath;
      const key = ses.keys.get(som)!;
      const warn = ls.every((l) => l.severity === "warning");
      return h("li", { class: `desk-line fail${warn ? " warn" : ""}` },
        h("span", { class: "desk-key", "aria-hidden": "true" }, String(key)),
        h("div", { class: "pw-needbody" },
          h("p", { class: "pw-needwhere" }, ses.steps.find((st) => st.fields.some((f) => f.somPath === som))?.title ?? ""),
          h("p", { class: "pw-needname" }, nameOf(ses, som)),
          ...ls.map((l) => h("p", { class: "pw-needmsg" }, l.message)),
          h("div", { class: "pw-needfoot" },
            h("button", { type: "button", class: "pw-go", onclick: () => fix(som), "aria-label": `Go to field ${key}: ${nameOf(ses, som)}` }, "Go to field"),
            ...ls.map((l) => cite(l.rule)))));
    };
    const errs = lines.filter((ls) => ls.some((l) => l.severity === "error"));
    const warns = lines.filter((ls) => ls.every((l) => l.severity === "warning"));
    if (!lines.length) return h("div", { class: "pw-needs" }, h("h2", { class: "pw-eyebrow" }, "What needs you"), h("p", { class: "pw-none" }, "Nothing. Every answer passes the checks that run here."));
    return h("div", { class: "pw-needs" },
      need ? h("h2", { class: "pw-eyebrow" }, "What needs you") : "",
      need ? h("ol", { class: "pw-needlist" }, ...errs.map(item)) : "",
      warns.length ? h("h2", { class: "pw-eyebrow" }, "Worth a look (does not block the download)") : "",
      warns.length ? h("ol", { class: "pw-needlist" }, ...warns.map(item)) : "");
  }

  /** The download, disabled with its reason until nothing needs the person. */
  function download(ses: Session, need: number): HTMLElement {
    const box = h("div", { class: "pw-download" });
    if (ses.written) {
      const w = ses.written;
      const failed = w.checks.filter((c) => !c.ok);
      box.append(
        h("a", { class: "pw-dl", id: "primary", href: w.url, download: w.filename }, `Download ${w.filename}`),
        h("p", { class: "pw-fine" }, `${w.size.toLocaleString("en")} bytes · SHA-256 ${w.hash.slice(0, 12)}… · ${ses.form.labels.aboutFile}`),
        h("details", { class: "pw-checks", open: failed.length > 0 },
          h("summary", {}, failed.length ? `${plural(failed.length, "check")} on the written file failed` : `${plural(w.checks.length, "check")} on the written file passed`),
          h("ul", { class: "desk-checklist" }, ...w.checks.map((c) => h("li", { class: c.ok ? "ok" : "bad" }, `${c.ok ? "✓" : "✗"} ${c.name}`)))),
        h("button", { type: "button", class: "pw-quiet", onclick: () => { ses.stepIndex = 0; go("fill"); } }, "Change answers"),
      );
      return box;
    }
    if (need > 0) {
      box.append(h("div", { class: "pw-dlrow" },
        h("button", { type: "button", id: "primary", class: "pw-dl", disabled: true, "aria-describedby": "dl-why" }, `Write into the ${ses.form.labels.fileNoun} and download`),
        h("p", { class: "pw-dlwhy", id: "dl-why" }, `Fix ${plural(need, "answer")} to enable the download`)));
      return box;
    }
    if (!ses.original) {
      const get = ses.form.getOriginal;
      box.append(
        h("button", { type: "button", id: "primary", class: "pw-dl", onclick: choose }, `Add the blank ${ses.form.short} PDF`),
        h("p", { class: "pw-fine" }, "Your answers are written into IRCC's own file, and this site does not host it. Download the blank form once, then choose it here; it never leaves this tab."),
        get ? h("a", { class: "pw-get", href: get.url, target: "_blank", rel: "noopener noreferrer" }, get.text) : "",
        notice ? h("p", { class: "pw-notice", role: "status" }, notice) : "",
      );
      return box;
    }
    const status = h("p", { class: "pw-notice", role: "status" });
    const ack = h("input", { type: "checkbox", id: "desk-ack", class: "pw-check", checked: ses.acknowledged, onchange: () => { ses.acknowledged = ack.checked; button.disabled = !ack.checked; hint.hidden = ack.checked; } });
    const hint = h("p", { class: "pw-dlwhy", hidden: ses.acknowledged }, "Tick the box to write the file.");
    const button = h("button", { type: "button", id: "primary", class: "pw-dl", disabled: !ses.acknowledged, onclick: () => void write(ses, button, status) },
      `Write into the ${ses.form.labels.fileNoun} and download`);
    box.append(
      h("p", { class: "pw-fine" }, ses.form.labels.aboutFile),
      h("label", { class: "pw-ack", for: "desk-ack" }, ack, h("span", {}, ses.form.labels.acknowledgement)),
      h("div", { class: "pw-dlrow" }, button, hint), status,
    );
    return box;
  }

  async function write(ses: Session, button: HTMLButtonElement, status: HTMLElement): Promise<void> {
    button.disabled = true;
    status.textContent = "Writing your answers into the original…";
    try {
      const out = await ses.form.plugin.prepare(ses.original!, ses.form.model, ses.values, { now: new Date() });
      const url = URL.createObjectURL(new Blob([out.bytes.slice()], { type: ses.form.plugin.file.mime }));
      // The hero after the write-back shows what the written file holds, read from its own data.
      ses.readBack = ses.form.plugin.file.mime === "application/pdf" ? await readValues(out.bytes.slice(), ses.form.model) : undefined;
      ses.written = {
        url, bytes: out.bytes.slice(), filename: out.filename, size: out.bytes.length, hash: await sha256Hex(out.bytes.slice()),
        checks: out.checks.filter((c) => !c.name.startsWith("datasets ")).map((c) => ({ name: c.name, ok: c.ok })),
      };
      paint();
      // The download the user just asked for, with the button they clicked.
      root.querySelector<HTMLAnchorElement>("a#primary")?.click();
    } catch (e) {
      status.textContent = `Not written: ${(e as Error).message}. Your answers are unchanged; check them and try again.`;
      button.disabled = false;
    }
  }

  /** Every rule, by section, behind one tap: what passed and what did not run, with citations. */
  function allRules(ses: Session): HTMLElement {
    const r = ses.report;
    return h("details", { class: "pw-allrules" },
      h("summary", {}, `Every rule, by section (${r.total})`),
      ...r.groups.map((g) => {
        const fails = new Set(g.lines.filter((l) => l.outcome === "fail").map((l) => l.somPath)).size;
        const rest = g.lines.filter((l) => l.outcome !== "fail");
        const pass = rest.filter((l) => l.outcome === "pass").length;
        const notRun = rest.length - pass;
        const tally = [fails ? `${fails} in the list` : "", pass ? `${pass} pass` : "", notRun ? `${notRun} not run` : ""].filter(Boolean).join(" · ");
        return h("details", { class: `pw-section${fails ? " has-fail" : ""}` },
          h("summary", {}, h("span", { class: "pw-section-title" }, g.title), h("span", { class: "pw-chip" }, tally)),
          rest.length ? h("ul", { class: "pw-rules" }, ...rest.map((l) => ruleLine(ses, l))) : "");
      }));
  }

  function ruleLine(ses: Session, l: ReportLine): HTMLElement {
    const label = l.outcome === "pass" ? "Pass" : "Not run";
    return h("li", { class: `desk-line ${l.outcome}` },
      h("span", { class: "pw-outcome" }, label),
      h("div", {},
        h("p", {}, `${captionOf(ses, l.somPath)} · ${RULE_KIND[l.rule.ruleType] ?? l.rule.ruleType}`),
        l.outcome === "not-run" ? h("p", { class: "pw-fine" }, plainReason(l.rule)) : "",
        cite(l.rule)),
    );
  }

  /** The rule's citation: source path, event and script hash, behind one tap. */
  function cite(rule: Rule): HTMLElement {
    const t = technical(rule);
    t.classList.add("pw-cite");
    t.querySelector("summary")!.textContent = "Where this rule comes from";
    return t;
  }

  function foot(): HTMLElement {
    return h("footer", { class: "pw-foot" }, "Independent open-source project. Not affiliated with IRCC, IBM or Adobe. Not legal advice. You are responsible for your answers.");
  }

  paint();
}
