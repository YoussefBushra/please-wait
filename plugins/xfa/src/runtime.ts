// Browser-side half of the XFA plugin: what an app needs at runtime (necropolis-kit K1).
import type { RuntimePlugin } from "../../../core/plugin.ts";
import { prepareXfa } from "./prepare.ts";
import { readAnswers } from "./read-answers.ts";

export const xfaRuntime: RuntimePlugin = {
  id: "xfa",
  technology: "XFA (Adobe LiveCycle)",
  file: { extension: "pdf", mime: "application/pdf" },
  async prepare(original, model, values, opts) {
    const { pdf, filename, checks } = await prepareXfa(original, model, values, opts);
    return { bytes: pdf, filename, checks };
  },
  readAnswers,
};
