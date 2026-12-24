import { test } from "node:test";
import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { handleMessage, startServer } from "../src/server.js";

const mockFetch = async () => ({
  ok: true,
  status: 200,
  json: async () => ({ pagination: { of: 0 }, results: [] }),
  text: async () => "{}",
});

test("initialize negotiates protocol version and advertises tools", async () => {
  const res = await handleMessage({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test" } },
  });
  assert.equal(res.id, 1);
  assert.equal(res.result.protocolVersion, "2025-03-26");
  assert.deepEqual(res.result.capabilities, { tools: {} });
  assert.equal(res.result.serverInfo.name, "public-records-mcp");
});

test("tools/list returns all eighteen tools", async () => {
  const res = await handleMessage({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  assert.equal(res.result.tools.length, 18);
});

test("ping returns an empty result", async () => {
  const res = await handleMessage({ jsonrpc: "2.0", id: 3, method: "ping" });
  assert.deepEqual(res.result, {});
});

test("tools/call returns JSON text content", async () => {
  const res = await handleMessage(
    {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "loc_search", arguments: { query: "test" } },
    },
    { fetchImpl: mockFetch, env: {} },
  );
  assert.equal(res.result.isError, false);
  const payload = JSON.parse(res.result.content[0].text);
  assert.equal(payload.source, "Library of Congress");
});

test("tool failures come back as isError results, not protocol errors", async () => {
  const res = await handleMessage(
    {
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: { name: "dpla_search", arguments: { query: "test" } },
    },
    { fetchImpl: mockFetch, env: {} },
  );
  assert.equal(res.error, undefined);
  assert.equal(res.result.isError, true);
  assert.match(res.result.content[0].text, /DPLA_API_KEY/);
});

test("unknown tool and unknown method get JSON-RPC errors", async () => {
  const badTool = await handleMessage({
    jsonrpc: "2.0",
    id: 6,
    method: "tools/call",
    params: { name: "nope", arguments: {} },
  });
  assert.equal(badTool.error.code, -32602);

  const badMethod = await handleMessage({ jsonrpc: "2.0", id: 7, method: "resources/list" });
  assert.equal(badMethod.error.code, -32601);
});

test("notifications get no response", async () => {
  const res = await handleMessage({ jsonrpc: "2.0", method: "notifications/initialized" });
  assert.equal(res, null);
});

test("stdio transport speaks newline-delimited JSON-RPC end to end", async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  let buffer = "";
  output.on("data", (chunk) => {
    buffer += chunk;
  });

  startServer({ input, output, fetchImpl: mockFetch, env: {} });
  input.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} })}\n`);
  input.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
  input.write("this is not json\n");
  input.write(`${JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" })}\n`);

  // Give the async line handler a tick to flush.
  await new Promise((resolve) => setTimeout(resolve, 50));
  input.end();

  const lines = buffer.trim().split("\n").map((line) => JSON.parse(line));
  assert.equal(lines.length, 3, "initialize + parse error + tools/list; notification is silent");
  assert.equal(lines[0].result.serverInfo.name, "public-records-mcp");
  assert.equal(lines[1].error.code, -32700);
  assert.equal(lines[2].result.tools.length, 18);
});
