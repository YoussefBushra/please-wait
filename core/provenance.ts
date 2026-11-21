// Provenance helpers: hashing for script provenance (R2.1, §3.1).
// Uses crypto.subtle so it runs in browsers and Node 24+ without node:crypto.

export async function sha256Hex(data: string | Uint8Array): Promise<string> {
  // crypto.subtle.digest requires a plain ArrayBuffer; copy in case the
  // buffer is a SharedArrayBuffer or a view into one.
  const encoded = typeof data === "string" ? new TextEncoder().encode(data) : data;
  const buf = encoded.buffer instanceof ArrayBuffer
    ? encoded.buffer
    : encoded.slice(0).buffer;           // copy → plain ArrayBuffer
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
