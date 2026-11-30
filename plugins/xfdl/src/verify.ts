// verify verb of the xfdl plugin. Structural checks that a filled file preserves the original (developer time).
// Browser-compatible: no node: imports in src/ (see .kiro/steering/tech.md).

// TODO(xfdl): implement verify.
export async function verify(original: Uint8Array, filled: Uint8Array, values: Record<string, string>): Promise<{ name: string; ok: boolean; detail: string }[]> {
  throw new Error("xfdl: verify not implemented");
}
