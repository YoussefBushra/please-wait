// Downloads official blank forms used as test fixtures and checks their
// SHA-256, so every test runs against the exact bytes the spike was proven on.
// Official forms are never committed. canada.ca resets curl connections, so
// this uses fetch with a browser User-Agent. Existing verified files are kept.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const FIXTURES = [
  {
    out: "fixtures/imm5645/imm5645e.pdf",
    url: "https://www.canada.ca/content/dam/ircc/documents/pdf/english/kits/forms/imm5645/01-01-2021/imm5645e.pdf",
    sha256: "d6ba4cab0363c22135d4a28e6f8d7bc08814827f3bfb3fdb25a4d944ffac7096",
  },
  {
    out: "fixtures/imm5257/imm5257e.pdf",
    url: "https://www.canada.ca/content/dam/ircc/documents/pdf/english/kits/forms/imm5257/01-11-2026/imm5257e.pdf",
    sha256: "0dc03b24e7914a178ad29e2cfae811045835a1d36d7a3c35f040251d0aca562e",
  },
];

const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

for (const f of FIXTURES) {
  if (existsSync(f.out) && sha256(readFileSync(f.out)) === f.sha256) {
    console.log(`ok ${f.out} (cached)`);
    continue;
  }
  const res = await fetch(f.url, { headers: { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36" } });
  if (!res.ok) throw new Error(`${f.url}: HTTP ${res.status}`);
  const buf = new Uint8Array(await res.arrayBuffer());
  const got = sha256(buf);
  if (got !== f.sha256) throw new Error(`${f.out}: SHA-256 ${got} does not match pinned ${f.sha256} (IRCC may have published a new version)`);
  mkdirSync(dirname(f.out), { recursive: true });
  writeFileSync(f.out, buf);
  console.log(`ok ${f.out} (${buf.length} bytes)`);
}
