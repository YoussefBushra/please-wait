// Downloads the blank official IRCC forms from their pinned canada.ca URLs into forms/ and
// verifies each SHA-256 (necropolis-kit K11). The PDFs are never committed (forms/*.pdf is
// gitignored); see forms/SOURCES.md for title, author, source and the reuse terms.
//
//   node scripts/fetch-forms.mjs            download what is missing, verify everything
//   node scripts/fetch-forms.mjs --offline  verify local copies only, no network
//
// Exit 0: every form present and verified. Exit 1: a hash mismatch, refused (IRCC may have
// published a newer version, which this project has not been checked against). Exit 2: a
// download failed or, offline, a copy is missing.
// FORMS_DIR overrides forms/ (tests). Verified copies are also placed where the apps and tests
// read them (fixtures/<form>/), unless NO_FIXTURE_COPY=1.
// canada.ca resets bare curl/fetch connections, so a browser User-Agent is sent.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const FORMS = [
  {
    form: "IMM 5257",
    file: "imm5257e.pdf",
    url: "https://www.canada.ca/content/dam/ircc/documents/pdf/english/kits/forms/imm5257/01-11-2026/imm5257e.pdf",
    sha256: "0dc03b24e7914a178ad29e2cfae811045835a1d36d7a3c35f040251d0aca562e",
    fixture: "fixtures/imm5257/imm5257e.pdf",
  },
  {
    form: "IMM 5645",
    file: "imm5645e.pdf",
    url: "https://www.canada.ca/content/dam/ircc/documents/pdf/english/kits/forms/imm5645/01-01-2021/imm5645e.pdf",
    sha256: "d6ba4cab0363c22135d4a28e6f8d7bc08814827f3bfb3fdb25a4d944ffac7096",
    fixture: "fixtures/imm5645/imm5645e.pdf",
  },
];

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const refuse = (f, got) => {
  console.error(`REFUSED ${f.form}: SHA-256 ${got} does not match the pinned ${f.sha256}. IRCC may have published a newer version, which this project has not been checked against. Nothing was written.`);
  process.exit(1);
};

const dir = process.env.FORMS_DIR ?? "forms";
const offline = process.argv.includes("--offline");
mkdirSync(dir, { recursive: true });
for (const f of FORMS) {
  const local = join(dir, f.file);
  if (existsSync(local)) {
    const got = sha256(readFileSync(local));
    if (got !== f.sha256) refuse(f, got);
    console.log(`ok ${f.form} ${local} (verified)`);
  } else if (offline) {
    console.error(`MISSING ${f.form}: ${local} (run without --offline to download it)`);
    process.exit(2);
  } else {
    let buf;
    try {
      const res = await fetch(f.url, { headers: { "User-Agent": UA } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      buf = new Uint8Array(await res.arrayBuffer());
    } catch (e) {
      console.error(`DOWNLOAD FAILED ${f.form}: ${f.url}: ${e.message}`);
      process.exit(2);
    }
    const got = sha256(buf);
    if (got !== f.sha256) refuse(f, got);
    writeFileSync(local, buf);
    console.log(`ok ${f.form} ${local} (${buf.length} bytes, downloaded and verified)`);
  }
  if (process.env.NO_FIXTURE_COPY !== "1" && !(existsSync(f.fixture) && sha256(readFileSync(f.fixture)) === f.sha256)) {
    mkdirSync(dirname(f.fixture), { recursive: true });
    copyFileSync(local, f.fixture);
  }
}
