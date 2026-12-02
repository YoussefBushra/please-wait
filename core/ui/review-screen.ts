// Review screen with provenance and the download gate (design §6.3, necropolis-kit K6.4).
import type { RuntimePlugin } from "../plugin.ts";
import { evaluate, type ValueMap } from "../rule-engine.ts";
import type { InteractionModel } from "../schema.ts";
import { h } from "./dom.ts";
import { downloadFilled } from "./export.ts";
import { demoBanner, footer, plainReason, technical, type CopiedFrom } from "./form-renderer.ts";
import { labels } from "./labels.ts";
import { buildReview, type SkippedRow } from "./review.ts";
import type { Step } from "./steps.ts";

export interface ReviewContext {
  model: InteractionModel;
  steps: Step[];
  values: ValueMap;
  original: Uint8Array;
  plugin: RuntimePlugin;
  acknowledged: boolean;
  copied: CopiedFrom;
  demo?: boolean;
  edit(stepIndex: number): void;
  setAcknowledged(v: boolean): void;
}

export function renderReview(root: HTMLElement, ctx: ReviewContext): void {
  const evaluation = evaluate(ctx.model, ctx.values, { now: new Date() });
  const r = buildReview(ctx.model, ctx.values, evaluation, ctx.acknowledged);
  const stepIndex = (id: string) => ctx.steps.findIndex((s) => s.id === id);
  const skippedCount = r.skippedFilled.length + r.skippedOther.length;

  const status = h("p", { class: "status", role: "status" });
  const download = h("button", {
    type: "button", class: "primary wide", disabled: !r.canDownload,
    onclick: async () => {
      download.disabled = true;
      status.textContent = `Preparing your ${labels().fileNoun}…`;
      try {
        const out = await downloadFilled(ctx.plugin, ctx.original, ctx.model, ctx.values);
        status.textContent = `Saved ${out.filename} (${out.bytes.toLocaleString()} bytes, SHA-256 ${out.sha256.slice(0, 8)}). ${labels().nextStep}`;
      } catch (e) {
        status.textContent = `The ${labels().fileNoun} was not created: ${(e as Error).message}`;
      }
      download.disabled = !r.canDownload;
    },
  }, `Download ${labels().fileNoun}`);
  const ack = h("input", { id: "ack", type: "checkbox", checked: ctx.acknowledged, onchange: () => ctx.setAcknowledged(ack.checked) });

  // Answers grouped by section, in form order.
  const groups = ctx.steps.map((s) => ({ step: s, answers: r.answers.filter((a) => a.stepId === s.id) })).filter((g) => g.answers.length);

  root.replaceChildren(
    h("header", { class: "banner" },
      h("p", { class: "eyebrow" }, "Before you download"),
      h("h1", {}, "Review your answers"),
    ),
    h("main", { class: "sheet" },
      ctx.demo ? demoBanner() : "",
      h("ul", { class: "tally" },
        h("li", {}, h("strong", {}, String(r.answers.length)), " answered"),
        h("li", { class: r.errors.length ? "bad" : "" }, h("strong", {}, String(r.errors.length)), " to fix"),
        h("li", {}, h("strong", {}, String(skippedCount)), " checks not run here"),
      ),
      r.errors.length || r.warnings.length ? h("section", { class: "block" },
        h("h2", {}, "Fix these first"),
        h("ul", { class: "problems" }, ...[...r.errors, ...r.warnings].map((i) => h("li", { class: i.severity },
          h("button", { type: "button", class: "link", onclick: () => ctx.edit(stepIndex(sectionOf(ctx.steps, i.somPath))) },
            i.message.includes(i.caption) ? i.message : `${i.caption}: ${i.message}`),
        ))),
      ) : "",
      ...groups.map((g) => h("section", { class: "block" },
        h("div", { class: "block-head" }, h("h2", {}, g.step.title),
          h("button", { type: "button", class: "link", onclick: () => ctx.edit(stepIndex(g.step.id)) }, "Edit")),
        h("dl", { class: "answers" }, ...g.answers.flatMap((a) => [h("dt", {}, a.caption || a.somPath.split(".").pop()!), h("dd", {}, a.display, ctx.copied.paths.has(a.somPath) ? h("span", { class: "copied" }, ` Copied from your ${ctx.copied.form}`) : "")])),
      )),
      skippedSection("Checks not run on your answers", r.skippedFilled, true),
      skippedSection("Other checks not run on these sections", r.skippedOther, false),
      h("section", { class: "gate" },
        h("label", { class: "choice", for: "ack" }, ack, h("span", {}, labels().acknowledgement)),
        ctx.demo ? demoBanner() : "",
        download,
        status,
        h("p", { class: "note" }, labels().aboutFile),
      ),
    ),
    h("nav", { class: "bottom" }, h("button", { type: "button", class: "secondary", onclick: () => ctx.edit(ctx.steps.length - 1) }, "Back to form")),
    footer(),
  );
}

function sectionOf(steps: Step[], somPath: string): string {
  return steps.find((s) => s.fields.some((f) => f.somPath === somPath))?.id ?? steps[0].id;
}

function skippedSection(title: string, rows: SkippedRow[], open: boolean): HTMLElement | string {
  if (!rows.length) return "";
  return h("details", { class: "block skipped", open },
    h("summary", {}, h("h2", {}, `${title} (${rows.length})`)),
    h("p", { class: "note" }, labels().skippedIntro),
    h("ul", {}, ...rows.map((s) => h("li", {},
      h("strong", {}, s.caption || s.rule.somPath.split(".").pop()!), " ", h("span", { class: "muted" }, plainReason(s.rule)),
      technical(s.rule),
    ))),
  );
}
