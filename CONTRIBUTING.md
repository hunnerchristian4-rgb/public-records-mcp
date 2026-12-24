# Contributing to public-records-mcp

Thanks for your interest! This is a small, zero-dependency MCP server; the bar
for contributing is intentionally low.

## Ground rules

- **Zero runtime dependencies.** The server implements the MCP stdio transport
  directly and uses Node's built-in `fetch`. Please keep it that way — it makes
  the package trivial to audit and install.
- **Read-only tools.** Every tool wraps a public, read-only API. No write
  operations, no scraping behind logins.
- **Keys from the environment only.** Never commit an API key, and make sure
  new code redacts credentials from error messages (see `redactUrl` in
  `src/tools.js`).
- **Graceful failures.** Missing keys, bad arguments, and upstream errors
  should produce a clear, actionable `ToolError`, never a crash or stack trace.

## Development setup

Requires Node.js 18+.

```bash
git clone <this-repo-url>
cd public-records-mcp
npm test
```

There is no install or build step. Tests mock `fetch`, so they run fully
offline and need no API keys.

## Adding a tool

1. Add the tool's name, description, and JSON Schema to `TOOL_DEFINITIONS`
   in `src/tools.js`. Descriptions matter: they are what the model reads when
   deciding whether to call the tool.
2. Write a handler that validates its arguments (see the `requireString` /
   `optionalInt` / `optionalEnum` helpers), builds the upstream URL with
   `URLSearchParams`, fetches via `fetchJson`, and returns normalized JSON.
3. Register the handler in the `HANDLERS` map.
4. Add mocked tests in `test/tools.test.js` covering the success path, the
   request shape (URL, headers), and any missing-key or validation errors.
5. Update the tool table and examples in `README.md`.

Good candidates for new sources: the National Archives Catalog, Chronicling
America, the Federal Register, Regulations.gov, data.gov, or state archives —
anywhere there's a free, documented, read-only JSON API.

## Pull requests

- Keep changes focused; one tool or fix per PR.
- `npm test` must pass. CI runs the suite on Node 18, 20, and 22.
- Match the existing code style (ES modules, two-space indent, semicolons).
- Describe what you changed and why, and link any relevant API docs.

## Reporting bugs

Open an issue with the tool name, the arguments you passed (with keys removed),
what you expected, and what came back. If an upstream API changed its response
shape, a trimmed sample of the new payload is extremely helpful.
