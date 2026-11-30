// Necropolis MCP server: JSON-RPC 2.0 over newline-delimited stdio (no SDK dependency).
// Started by Kiro from .kiro/settings/mcp.json. Logs go to stderr; stdout carries protocol only.
import { createInterface } from "node:readline";
import { TOOLS } from "./tools.ts";

const PROTOCOL = "2025-06-18";
const send = (msg: object) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\n");

async function handle(req: { id?: number | string; method: string; params?: Record<string, unknown> }): Promise<void> {
  const reply = (result: unknown) => req.id !== undefined && send({ id: req.id, result });
  const fail = (code: number, message: string) => req.id !== undefined && send({ id: req.id, error: { code, message } });
  switch (req.method) {
    case "initialize":
      return void reply({
        protocolVersion: (req.params?.protocolVersion as string) ?? PROTOCOL,
        capabilities: { tools: {} },
        serverInfo: { name: "necropolis", version: "0.1.0" },
      });
    case "notifications/initialized":
      return;
    case "ping":
      return void reply({});
    case "tools/list":
      return void reply({ tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
    case "tools/call": {
      const tool = TOOLS.find((t) => t.name === req.params?.name);
      if (!tool) return void fail(-32602, `unknown tool ${String(req.params?.name)}`);
      try {
        const result = await (tool.run as (a: unknown) => Promise<unknown>)(req.params?.arguments ?? {});
        return void reply({ content: [{ type: "text", text: JSON.stringify(result, null, 2) }], isError: false });
      } catch (e) {
        return void reply({ content: [{ type: "text", text: (e as Error).message }], isError: true });
      }
    }
    default:
      return void fail(-32601, `method not found: ${req.method}`);
  }
}

const rl = createInterface({ input: process.stdin });
let queue: Promise<unknown> = Promise.resolve();
rl.on("line", (line) => {
  if (!line.trim()) return;
  let req;
  try {
    req = JSON.parse(line);
  } catch {
    send({ id: null, error: { code: -32700, message: "parse error" } });
    return;
  }
  queue = queue.then(() => handle(req)).catch((e) => process.stderr.write(String(e) + "\n"));
});
