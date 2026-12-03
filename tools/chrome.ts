// Headless Chrome over the DevTools protocol, for tests and tools/e2e.ts that need a real rendering engine
// (accessibility tree, computed styles, layout, real key presses). No dependency: Node's own
// WebSocket and fetch. Chrome is found via CHROME_PATH or the usual install paths.
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, statSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";

const CANDIDATES = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
];
export const CHROME = CANDIDATES.find((p): p is string => !!p && existsSync(p));

const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };

/** Serves `dirs` (url prefix → folder) on a free port. */
export async function serve(dirs: Record<string, string>): Promise<{ origin: string; server: Server }> {
  const server = createServer((q, s) => {
    const url = (q.url ?? "/").split("?")[0];
    const prefix = Object.keys(dirs).find((p) => url.startsWith(p));
    let p = prefix ? join(dirs[prefix], url.slice(prefix.length)) : "";
    if (p && existsSync(p) && statSync(p).isDirectory()) p = join(p, "index.html");
    if (!p || !existsSync(p)) { s.writeHead(404); s.end(); return; }
    s.writeHead(200, { "content-type": TYPES[extname(p)] ?? "application/octet-stream" });
    s.end(readFileSync(p));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  return { origin: `http://127.0.0.1:${port}`, server };
}

export interface Page {
  send(method: string, params?: object): Promise<any>;
  eval<T = unknown>(expression: string): Promise<T>;
  errors: string[];
  /** Called with every protocol event ({ method, params }). */
  on(listener: (event: { method: string; params: any }) => void): void;
  close(): void;
}

export async function openPage(width = 390, height = 844): Promise<Page> {
  if (!CHROME) throw new Error("no Chrome found (set CHROME_PATH)");
  const port = 9400 + Math.floor(Math.random() * 500);
  const chrome: ChildProcess = spawn(CHROME, [
    "--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "a11y-"))}`,
    `--window-size=${width},${height}`, "--force-device-scale-factor=1", "about:blank",
  ], { stdio: "ignore" });
  let targets: { type: string; webSocketDebuggerUrl: string }[] = [];
  for (let i = 0; i < 50 && !targets.length; i++) {
    await new Promise((r) => setTimeout(r, 100));
    try { targets = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter((t: { type: string }) => t.type === "page"); } catch { /* not up yet */ }
  }
  const ws = new WebSocket(targets[0].webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r));
  let id = 0;
  const pending = new Map<number, (m: any) => void>();
  const errors: string[] = [];
  const listeners: ((event: { method: string; params: any }) => void)[] = [];
  ws.addEventListener("message", (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method) for (const l of listeners) l(m);
    if (m.id && pending.has(m.id)) { pending.get(m.id)!(m); pending.delete(m.id); }
    if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description ?? "exception");
  });
  const send = (method: string, params: object = {}) => new Promise<any>((r) => {
    const i = ++id;
    pending.set(i, r);
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  await send("Runtime.enable");
  await send("DOM.enable");
  await send("Accessibility.enable");
  return {
    send,
    errors,
    on: (l) => { listeners.push(l); },
    async eval<T>(expression: string): Promise<T> {
      const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? expression);
      return r.result?.result?.value as T;
    },
    close() { ws.close(); chrome.kill(); },
  };
}
