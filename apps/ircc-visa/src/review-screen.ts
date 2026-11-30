// Review screen with provenance and the download gate (design §6.3).
import { evaluate, type ValueMap } from "../../../core/rule-engine.ts";
import type { InteractionModel } from "../../../core/schema.ts";
import { h } from "./dom.ts";
import { downloadFilled } from "./export.ts";
import { footer } from "./form-renderer.ts";
import { buildReview } from "./review.ts";
import type { Step } from "./steps.ts";

export interface ReviewContext {
  model: InteractionModel;
  steps: Step[];
  values: ValueMap;
  pdf: Uint8Array;
  acknowledged: boolean;
  edit(stepIndex: number): void;
  setAcknowledged(v: boolean): void;
}

export function renderReview(root: HTMLElement, ctx: ReviewContext): void {
  const evaluation = evaluate(ctx.model, ctx.values, { now: new Date() });
  const r = buildReview(ctx.model, ctx.values, evaluation, ctx.acknowledged);
  const stepIndex = (id: string) => ctx.steps.findIndex((s) => s.id === id);

  const status = h("p", { class: "status", role: "status" });
  const download = h("button", {
    type: "button", class: "primary", disabled: !r.canDownload,
    onclick: async () => {
      download.disabled = true;
      status.textContent = "Preparing your PDF…";
      try {
        const out = await downloadFilled(ctx.pdf, ctx.model, ctx.values);
        status.textContent = `Saved ${out.filename} (${out.bytes.toLocaleString()} bytes, SHA-256 ${out.sha256.slice(0, 8)}). Next: open it on a computer in Adobe Acrobat Reader and press Validate.`;
      } catch (e) {
        status.textContent = `Could not prepare the PDF: ${(e as Error).message}`;
      }
      download.disabled = !r.canDownload;
    },
  }, "Download PDF");

  const ack = h("input", { id: "ack", type: "checkbox", checked: ctx.acknowledged, onchange: () => ctx.setAcknowledged(ack.checked) });

  const parts: (Node | null)[] = [
    h("header", { class: "top" }, h("h1", {}, "Review your answers")),
    h("main", {},
      h("section", {},
        h("h2", {}, `Your answers (${r.answers.length})`),
        r.answers.length ? h("ul", { class: "answers" }, ...r.answers.map((a) => h("li", {},
          h("div", {}, h("strong", {}, a.caption || a.somPath.split(".").pop()!), h("div", {}, a.display)),
          h("button", { type: "button", class: "link", onclick: () => ctx.edit(stepIndex(a.stepId)) }, "Edit"),
        ))) : h("p", { class: "note" }, "Nothing answered yet."),
      ),
      r.errors.length || r.warnings.length ? h("section", {},
        h("h2", {}, "Problems to fix"),
        h("ul", { class: "problems" }, ...[...r.errors, ...r.warnings].map((i) => h("li", { class: i.severity },
          h("strong", {}, `${i.severity === "error" ? "Must fix" : "Check"}: `),
          i.message.includes(i.caption) ? i.message : `${i.message} (${i.caption})`,
        ))),
      ) : null,
      skippedSection("Checks we could not run on your answers", r.skippedFilled),
      skippedSection("Other checks on this page we did not run", r.skippedOther),
      h("section", { class: "gate" },
        h("label", { class: "radio", for: "ack" }, ack, " I understand some checks were not run. Adobe Reader will do its own validation when I press Validate, and I am responsible for my answers."),
        download,
        status,
        h("p", { class: "note" }, "The PDF is the original official form with your answers written in. Open it on a computer in Adobe Acrobat Reader and press Validate to generate the barcodes."),
      ),
    ),
    h("nav", { class: "bottom" }, h("button", { type: "button", class: "secondary", onclick: () => ctx.edit(ctx.steps.length - 1) }, "Back to form")),
    footer(),
  ];
  root.replaceChildren(...parts.filter((p): p is Node => p !== null));
}

function skippedSection(title: string, rows: ReturnType<typeof buildReview>["skippedFilled"]): HTMLElement | null {
  if (!rows.length) return null;
  return h("section", {},
    h("h2", {}, `${title} (${rows.length})`),
    h("ul", { class: "skipped" }, ...rows.map((s) => h("li", {},
      h("details", {},
        h("summary", {}, `${s.caption || s.rule.somPath.split(".").pop()}: ${s.rule.reason ?? s.rule.status}`),
        h("div", { class: "cite" },
          `SOM path: ${s.rule.somPath}`, h("br"),
          `Event: ${s.rule.eventOrElement}`, h("br"),
          `Status: ${s.rule.status} · method: ${s.rule.provenance.translationMethod}`, h("br"),
          `Script SHA-256: ${s.rule.scriptHash}`,
          s.rule.reason ? h("br") : null, s.rule.reason ? `Reason: ${s.rule.reason}` : null,
        ),
        s.rule.provenance.excerpt ? h("pre", { class: "excerpt" }, s.rule.provenance.excerpt) : null,
      ),
    ))),
  );
}
