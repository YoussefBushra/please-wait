// The XFA plugin as a RevivalPlugin (necropolis-kit K1.3). Browser-compatible.
import type { RevivalPlugin } from "../../../core/plugin.ts";
import { inspectXfa } from "./inspect.ts";
import { buildModel, type MapOptions } from "./map/model.ts";
import { xfaRuntime } from "./runtime.ts";
import { verifyFill } from "./verify.ts";
import { verifyModel } from "./verify-model.ts";

export const xfaPlugin: RevivalPlugin = {
  ...xfaRuntime,
  inspect: async (original) => (await inspectXfa(original)).report,
  map: (original, opts) => buildModel(original, opts as MapOptions),
  async verify(original, filled, model, values) {
    const data: Record<string, string> = {};
    for (const [k, v] of Object.entries(values)) {
      const f = model.fields.find((x) => x.somPath === k);
      if (f?.dataPath) data[f.dataPath] = v;
    }
    return [...(await verifyModel(original, model)), ...(await verifyFill(original, filled, data))];
  },
};
