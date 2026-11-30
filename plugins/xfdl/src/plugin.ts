// The XFDL plugin as a RevivalPlugin (necropolis-kit K1.3). Browser-compatible.
import type { RevivalPlugin, RuntimePlugin } from "../../../core/plugin.ts";
import { inspect } from "./inspect.ts";
import { mapXfdl } from "./map.ts";
import { prepareXfdl } from "./prepare.ts";
import { verifyXfdl } from "./verify.ts";

export const xfdlRuntime: RuntimePlugin = {
  id: "xfdl",
  technology: "XFDL (PureEdge / IBM Lotus Forms)",
  file: { extension: "xfdl", mime: "application/vnd.xfdl" },
  async prepare(original, model, values, opts) {
    const { bytes, filename, checks } = await prepareXfdl(original, model, values, opts);
    return { bytes, filename, checks };
  },
};

export const xfdlPlugin: RevivalPlugin = {
  ...xfdlRuntime,
  inspect,
  map: mapXfdl,
  async verify(original, filled, model, values) {
    const { written } = await prepareXfdl(original, model, values, { now: new Date() });
    return verifyXfdl(original, filled, written);
  },
};
