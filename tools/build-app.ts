// Runs one app's Vite build (npm run <script> -w <workspace> [-- args]). Vite 8 refuses to
// start a second build of the same project while one runs ("Found another Vite build process
// for this project"), and node --test runs test files in parallel, so that one error is waited
// out and retried; any other failure is thrown with Vite's output.
import { spawnSync } from "node:child_process";

const BUSY = "Found another Vite build process";

export function buildApp(workspace: string, opts: { script?: string; args?: string[]; env?: Record<string, string>; inherit?: boolean } = {}): void {
  const argv = ["run", opts.script ?? "build", "-w", workspace, ...(opts.args?.length ? ["--", ...opts.args] : [])];
  for (let attempt = 1; ; attempt++) {
    const r = spawnSync("npm", argv, { encoding: "utf8", env: { ...process.env, ...opts.env } });
    if (r.status === 0) {
      if (opts.inherit) process.stdout.write(r.stdout);
      return;
    }
    const out = `${r.stdout}\n${r.stderr}`;
    if (!out.includes(BUSY) || attempt >= 180) throw new Error(`npm ${argv.join(" ")} failed (attempt ${attempt}):\n${out.slice(-3000)}`);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000 + Math.random() * 1000);
  }
}
