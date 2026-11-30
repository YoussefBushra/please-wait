// Vite plugins shared by the revival apps (build time only).
import { readFileSync } from "node:fs";
import type { Plugin } from "vite";

/** Exposes a file as a base64 string module, so the app never fetches it at runtime.
 *  The app still checks its SHA-256 against the interaction model before starting.
 *  With EMBED_ORIGINAL=0 (hosted builds) the module is an empty string and nothing is read:
 *  the user chooses their own copy, so an official form is never redistributed. */
export function embedFile(id: string, path: string): Plugin {
  const embed = process.env.EMBED_ORIGINAL !== "0";
  return {
    name: `embed:${id}`,
    resolveId: (source) => (source === id ? "\0" + id : null),
    load(loaded) {
      if (loaded !== "\0" + id) return null;
      if (!embed) return "export default \"\";";
      this.addWatchFile(path);
      return `export default ${JSON.stringify(readFileSync(path).toString("base64"))};`;
    },
  };
}

/** Dev server only: Vite injects CSS as inline <style> tags and talks to the page over a
 *  WebSocket for hot reload, which the production CSP forbids. `vite build` keeps the strict CSP. */
export function devCsp(): Plugin {
  return {
    name: "dev-csp",
    apply: "serve",
    transformIndexHtml: (html) =>
      html
        .replace("style-src 'self'", "style-src 'self' 'unsafe-inline'")
        .replace("connect-src 'none'", "connect-src 'self' wss: ws:"),
  };
}
