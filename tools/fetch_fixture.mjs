// Downloads the official blank IMM 5257 form and checks its SHA-256, so every
// test runs against the exact bytes the spike was proven on. canada.ca resets
// curl connections, so this uses Node's fetch with a browser User-Agent.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";

const FIXTURES = [
  {
    out: "fixtures/imm5257/imm5257e.pdf",
    url: "https://www.canada.ca/content/dam/ircc/documents/pdf/english/kits/forms/imm5257/01-11-2026/imm5257e.pdf",
    sha256: "0dc03b24e7914a178ad29e2cfae811045835a1d36d7a3c35f040251d0aca562e",
  },
];

for (const f of FIXTURES) {
  const res = await fetch(f.url, { headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36" } });
  if (!res.ok) throw new Error(`${f.url}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const got = createHash("sha256").update(buf).digest("hex");
  if (got !== f.sha256) throw new Error(`${f.out}: SHA-256 ${got} does not match pinned ${f.sha256} (IRCC may have published a new version)`);
  mkdirSync(f.out.replace(/\/[^/]+$/, ""), { recursive: true });
  writeFileSync(f.out, buf);
  console.log(`ok ${f.out} (${buf.length} bytes)`);
}
