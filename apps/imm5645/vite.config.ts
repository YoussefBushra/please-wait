import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import basicSsl from "@vitejs/plugin-basic-ssl";
import { defineConfig } from "vite";
import { devCsp, embedFile } from "../../tools/vite-plugins.ts";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../..");

export default defineConfig({
  root: here,
  base: "./",
  plugins: [basicSsl(), embedFile("virtual:official-pdf", resolve(repo, "fixtures/imm5645/imm5645e.pdf")), devCsp()],
  server: { host: true, port: 5175, fs: { allow: [repo] } },
  build: { outDir: "dist", emptyOutDir: true, target: "es2022", sourcemap: false },
});
