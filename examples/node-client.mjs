/**
 * Minimal programmatic MCP client: spawns the server over stdio, runs the
 * initialize handshake, lists tools, and makes one call.
 *
 * Usage:
 *   node examples/node-client.mjs
 *
 * The example call uses loc_search, which needs no API key. Set the key
 * environment variables (DPLA_API_KEY, FRED_API_KEY, ...) before running if
 * you swap in a different tool below.
 */
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import path from "node:path";

const serverPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "bin",
  "public-records-mcp.js",
);

const server = spawn(process.execPath, [serverPath], {
  stdio: ["pipe", "pipe", "inherit"],
  env: process.env,
});

let nextId = 1;
const pending = new Map();
createInterface({ input: server.stdout }).on("line", (line) => {
  const message = JSON.parse(line);
  pending.get(message.id)?.(message);
  pending.delete(message.id);
});

function request(method, params) {
  const id = nextId++;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    server.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
  });
}

function notify(method) {
  server.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method })}\n`);
}

const init = await request("initialize", {
  protocolVersion: "2024-11-05",
  capabilities: {},
  clientInfo: { name: "node-client-example", version: "0.1.0" },
});
console.log("Server:", init.result.serverInfo, "protocol:", init.result.protocolVersion);
notify("notifications/initialized");

const { result: { tools } } = await request("tools/list");
console.log("Tools:", tools.map((t) => t.name).join(", "));

const call = await request("tools/call", {
  name: "loc_search",
  arguments: { query: "Chester County South Carolina", format: "maps", limit: 3 },
});
console.log(call.result.content[0].text);

server.stdin.end();
server.kill();
