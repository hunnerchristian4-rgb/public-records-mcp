#!/usr/bin/env node
import { startServer, SERVER_INFO } from "../src/server.js";

const arg = process.argv[2];
if (arg === "--help" || arg === "-h") {
  console.log(`public-records-mcp ${SERVER_INFO.version} — MCP server (stdio) with 18 public-records tools.

Usage:
  npx -y public-records-mcp        Start the server (speaks JSON-RPC on stdio;
                                   connect it from Claude Desktop/Code or any MCP client)
  public-records-mcp --help        This message
  public-records-mcp --version     Print version

9 tools need no API key. The rest read free keys from environment variables
(DPLA_API_KEY, NARA_API_KEY, FRED_API_KEY, ...). See README.md.`);
} else if (arg === "--version" || arg === "-v") {
  console.log(SERVER_INFO.version);
} else {
  startServer();
}
