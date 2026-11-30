// prepare verb of the xfdl plugin. Write the applicant's answers back into the original file (runtime, browser only, zero network).
// Browser-compatible: no node: imports in src/ (see .kiro/steering/tech.md).

// TODO(xfdl): implement prepare.
export async function prepare(original: Uint8Array, values: Record<string, string>): Promise<Uint8Array> {
  throw new Error("xfdl: prepare not implemented");
}
