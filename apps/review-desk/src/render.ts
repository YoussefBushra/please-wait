// Renders the original form large, with pdf.js (the engine Firefox uses), and marks fields on it.
// Dynamic XFA (IMM 5257): pdf.js's XFA HTML; each field carries the chain of subform names,
// which gives its SOM path. Static XFA (IMM 5645): page images plus the AcroForm widget
// rectangles, named like IMM_5645[0].page1[0]...AppName[0]. Nothing here reads or sends answers.
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import "pdfjs-dist/web/pdf_viewer.css";
import type { InteractionModel } from "../../../core/schema.ts";
import { controlFor } from "../../../core/ui/controls.ts";
import { buildSteps } from "../../../core/ui/steps.ts";
import { xfaFieldIds, type XfaNode } from "./xfa-ids.ts";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export interface RenderedForm {
  /** Elements that show each field, by SOM path. */
  fields: Map<string, HTMLElement[]>;
  kind: "xfa" | "static" | "sheet";
  pages: number;
  setValues(values: Record<string, string>, model: InteractionModel): void;
}

/** "IMM_5645[0].page1[0].Child[1].ChildName[0]" → "IMM_5645.page1.Child[1].ChildName" */
export const widgetSom = (name: string) => name.replace(/\[0\]/g, "");

/** Drawings hidden in the render: symbols (IMM 5257 page 1) and the scripts-disabled notice. */
export const HIDDEN_DRAWS = new Set(["wordmark", "flag", "JavaScriptMessage"]);

const linkService = { addLinkAttributes() {}, getDestinationHash: () => "#", navigateTo() {}, externalLinkTarget: 0, externalLinkRel: "" };

/** A rectangle in millimetres from the page's top-left corner, as the XFA template places drawings. */
export interface CoverRect { page: number; x: number; y: number; w: number; h: number; why: string }

export async function renderPdf(container: HTMLElement, bytes: Uint8Array, opts: { scale?: number; cover?: CoverRect[] } = {}): Promise<RenderedForm> {
  const scale = opts.scale ?? 1.35;
  container.replaceChildren();
  const doc = await pdfjs.getDocument({ data: bytes.slice(), enableXfa: true, isEvalSupported: false, verbosity: 0 }).promise;
  const fields = new Map<string, HTMLElement[]>();
  const add = (som: string, el: HTMLElement) => fields.set(som, [...(fields.get(som) ?? []), el]);
  if (doc.isPureXfa) {
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const viewport = page.getViewport({ scale });
      // pdf.js sets its own class on the layer div, so the page frame is a separate wrapper.
      const pageEl = document.createElement("div");
      pageEl.className = "desk-page";
      pageEl.style.width = `${viewport.width}px`;
      pageEl.style.height = `${viewport.height}px`;
      const div = document.createElement("div");
      pageEl.append(div);
      container.append(pageEl);
      const xfaHtml = await (page as unknown as { getXfa(): Promise<XfaNode> }).getXfa();
      pdfjs.XfaLayer.render({ viewport: viewport.clone({ dontFlip: true }), div, xfaHtml: xfaHtml as never, annotationStorage: doc.annotationStorage, linkService: linkService as never, intent: "display" });
      for (const [som, ids] of xfaFieldIds(xfaHtml)) for (const id of ids) { const el = div.querySelector<HTMLElement>(`[data-element-id="${id}"]`); if (el) add(som, el); } // pdf.js writes ids as data-element-id
    }
    // Government of Canada symbols may not be reproduced (canada.ca terms, forms/SOURCES.md):
    // the drawings that carry them are hidden. So is the form's own "JavaScript has been
    // disabled" notice, which the form's initialize script hides in Reader; pdf.js runs no
    // form scripts.
    for (const el of Array.from(container.querySelectorAll<HTMLElement>("[xfaname]"))) {
      if (HIDDEN_DRAWS.has(el.getAttribute("xfaname") ?? "")) el.style.visibility = "hidden";
    }
    // The render is a view; answers are edited in the step-by-step form.
    container.querySelectorAll<HTMLElement>("input, select, textarea, button").forEach((e) => { e.tabIndex = -1; e.setAttribute("aria-hidden", "true"); });
    return { fields, kind: "xfa", pages: doc.numPages, setValues: (v, m) => setXfaValues(fields, v, m) };
  }
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale });
    const wrap = document.createElement("div");
    wrap.className = "desk-page desk-static";
    wrap.style.width = `${viewport.width}px`;
    wrap.style.height = `${viewport.height}px`;
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width * devicePixelRatio);
    canvas.height = Math.floor(viewport.height * devicePixelRatio);
    canvas.style.width = `${viewport.width}px`;
    canvas.style.height = `${viewport.height}px`;
    wrap.append(canvas);
    container.append(wrap);
    await page.render({ canvasContext: canvas.getContext("2d")!, viewport, transform: devicePixelRatio === 1 ? undefined : [devicePixelRatio, 0, 0, devicePixelRatio, 0, 0] }).promise;
    // Government of Canada symbols drawn into a static page are covered (canada.ca terms).
    const mm = (v: number) => (v * 72 / 25.4) * scale;
    for (const c of (opts.cover ?? []).filter((r) => r.page === p)) {
      const box = document.createElement("div");
      box.className = "desk-cover";
      box.title = c.why;
      box.style.left = `${mm(c.x) - 3}px`; box.style.top = `${mm(c.y) - 3}px`;
      box.style.width = `${mm(c.w) + 6}px`; box.style.height = `${mm(c.h) + 6}px`;
      wrap.append(box);
    }
    for (const a of await page.getAnnotations()) {
      if (a.subtype !== "Widget" || !a.fieldName) continue;
      const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(a.rect);
      const box = document.createElement("div");
      box.className = "desk-widget";
      box.style.left = `${Math.min(x1, x2)}px`;
      box.style.top = `${Math.min(y1, y2)}px`;
      box.style.width = `${Math.abs(x2 - x1)}px`;
      box.style.height = `${Math.abs(y2 - y1)}px`;
      wrap.append(box);
      add(widgetSom(a.fieldName), box);
    }
  }
  return { fields, kind: "static", pages: doc.numPages, setValues: (v, m) => setStaticValues(fields, v, m) };
}

function display(model: InteractionModel, som: string, v: string): string {
  const f = model.fields.find((x) => x.somPath === som);
  if (f?.uiType === "checkButton") return v === f.options?.[0]?.value ? "✓" : "";
  return f?.options?.find((o) => o.value === v)?.label ?? v;
}

function setXfaValues(fields: Map<string, HTMLElement[]>, values: Record<string, string>, model: InteractionModel): void {
  for (const [som, els] of fields) {
    const v = values[som] ?? "";
    for (const el of els) {
      const f = model.fields.find((x) => x.somPath === som);
      for (const input of Array.from(el.querySelectorAll<HTMLInputElement>("input"))) {
        if (input.type === "radio") input.checked = !!v && input.getAttribute("xfaOn") === v;
        else if (input.type === "checkbox") input.checked = !!v && v === f?.options?.[0]?.value;
        else input.value = display(model, som, v);
      }
      for (const t of Array.from(el.querySelectorAll("textarea"))) t.value = v;
      for (const s of Array.from(el.querySelectorAll("select"))) s.value = v;
    }
  }
}

function setStaticValues(fields: Map<string, HTMLElement[]>, values: Record<string, string>, model: InteractionModel): void {
  for (const [som, els] of fields) for (const el of els) el.textContent = values[som] ? display(model, som, values[som]) : "";
}

/**
 * The answers laid out in the form's own sections and order, on a paper sheet: used for XFDL
 * (no page renderer here) and for an IRCC form whose original PDF has not been added yet.
 */
export function renderSheet(container: HTMLElement, model: InteractionModel): RenderedForm {
  container.replaceChildren();
  const sheet = document.createElement("div");
  sheet.className = "desk-sheet";
  const fields = new Map<string, HTMLElement[]>();
  for (const step of buildSteps(model)) {
    const shown = step.fields.filter((f) => controlFor(f).kind !== "derived");
    if (!shown.length) continue;
    const head = document.createElement("h3");
    head.className = "desk-sheet-head";
    head.textContent = step.title;
    sheet.append(head);
    for (const f of shown) {
      const row = document.createElement("div");
      row.className = "desk-sheet-row";
      const label = document.createElement("span");
      label.className = "desk-sheet-label";
      label.textContent = f.caption?.replace(/\s+/g, " ").trim() || f.somPath.split(".").pop()!;
      const value = document.createElement("span");
      value.className = "desk-sheet-value";
      row.append(label, value);
      sheet.append(row);
      fields.set(f.somPath, [row]);
    }
  }
  container.append(sheet);
  return {
    fields, kind: "sheet", pages: 1,
    setValues: (v, m) => { for (const [som, [row]] of fields) row.querySelector(".desk-sheet-value")!.textContent = v[som] ? display(m, som, v[som]) : "—"; },
  };
}
