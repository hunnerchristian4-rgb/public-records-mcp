# Good first issues — public-records-mcp

New here? Start with the offline test suite (`npm test` — mocked, no keys, no network), then pick one.

Copy any draft below into a new GitHub issue (title, body, labels). Each is scoped to one sitting, needs no API key unless noted, and has an acceptance check. Comment on the issue before starting so two people don't build the same thing.

---

## 1. Add a `state-archives` link-out tool for one state (pick yours)

**Labels:** `good first issue`, `enhancement`, `help wanted`

**Body:**

Property/business records are link-outs because no free API exists. State archives are the same shape: add one state (e.g. SC Department of Archives and History) as official search URLs with guidance, following `property_records_links` in `src/tools.js`. No scraping, official URLs only.

**Acceptance:** New tool listed in README tools table, argument validation + a mocked test, `npm test` green.

---

## 2. Document every tool's exact output shape with a fixture example

**Labels:** `good first issue`, `documentation`

**Body:**

Pick one tool, capture its normalized JSON from the existing mocked tests, and add a short `examples/output-<tool>.json` plus a README link. Real shapes beat prose for MCP client authors.

**Acceptance:** Example file matches what the mocked test returns; README links it from the tools table.

---

## 3. Fielded-query cookbook for Smithsonian + Europeana

**Labels:** `good first issue`, `documentation`

**Body:**

Both tools accept fielded/Lucene syntax (`unit_code:SAAM`, `TYPE:IMAGE`…) but the README only hints at it. Add `examples/fielded-queries.md` with 4–5 verified-shaped examples per source, each with the plain-English question it answers. No live key needed — base the shapes on the tool schemas in `src/tools.js` and upstream docs linked from the README.

**Acceptance:** Examples match the argument schemas; README links the cookbook from the tools table.
---

## 4. Retry-After awareness for 429 responses

**Labels:** `good first issue`, `enhancement`

**Body:**

When an upstream returns 429 with `Retry-After`, surface that wait time in the tool error instead of a generic failure, so agents can back off intelligently. Do not add automatic retries beyond the existing loc.gov one.

**Acceptance:** Mocked 429 test asserts the error names the wait; no key material in the message.

---

## 5. Propose source #19: free official API candidates

**Labels:** `good first issue`, `discussion`, `help wanted`

**Body:**

Open an issue (not a PR) proposing the next source: official API docs link, auth model (must have a free tier), rate limits, and one example query a researcher would actually ask. Scrape-only or paywalled sources will be declined with thanks — see README notes.

**Acceptance:** Issue contains docs link + auth + example query; maintainer labels it `candidate` or explains why not.
