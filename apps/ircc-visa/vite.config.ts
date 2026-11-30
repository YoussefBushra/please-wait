import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import basicSsl from "@vitejs/plugin-basic-ssl";
import { defineConfig, type Plugin } from "vite";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../..");
const OFFICIAL_PDF = resolve(repo, "fixtures/imm5257/imm5257e.pdf");

/** Exposes the downloaded, hash-pinned official PDF as base64, so the app never fetches it.
 *  The app still checks its SHA-256 against the interaction model before starting. */
function officialPdf(): Plugin {
  const id = "virtual:official-pdf";
  return {
    name: "official-pdf",
    resolveId: (source) => (source === id ? "\0" + id : null),
    load(loaded) {
      if (loaded !== "\0" + id) return null;
      this.addWatchFile(OFFICIAL_PDF);
      return `export default ${JSON.stringify(readFileSync(OFFICIAL_PDF).toString("base64"))};`;
    },
  };
}

export default defineConfig({
  root: here,
  base: "./",
  plugins: [basicSsl(), officialPdf()],
  server: { host: true, fs: { allow: [repo] } },
  build: { outDir: "dist", emptyOutDir: true, target: "es2022", sourcemap: false },
});
