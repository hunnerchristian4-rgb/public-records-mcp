# public-records-mcp

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node.js >= 18](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg)](https://nodejs.org)
[![MCP](https://img.shields.io/badge/Model%20Context%20Protocol-compatible-blue.svg)](https://modelcontextprotocol.io)
[![Dependencies: none](https://img.shields.io/badge/dependencies-none-success.svg)](package.json)
[![CI](https://img.shields.io/badge/CI-GitHub%20Actions-2088FF.svg)](.github/workflows/ci.yml)

An [MCP](https://modelcontextprotocol.io) (Model Context Protocol) server that gives
Claude — or any MCP client — read-only access to eighteen major public-records and
open-data sources:

- **Library of Congress** — books, photos, maps, newspapers, manuscripts, audio
- **DPLA** (Digital Public Library of America) — aggregated library/archive/museum metadata
- **CourtListener** (Free Law Project) — court opinions, RECAP dockets, judges
- **U.S. Census Bureau** — ACS, decennial census, and other datasets
- **FRED** (Federal Reserve Economic Data) — economic time series
- **National Archives Catalog (NARA)** — federal records descriptions, incl. Freedmen's Bureau
- **Smithsonian Open Access** — CC0 records and media from all Smithsonian museums
- **Europeana** — digitized cultural heritage from European libraries, museums, archives
- **Congress.gov** — bills, resolutions, and members of the U.S. Congress
- **Chronicling America** — full-text historic U.S. newspaper pages (1770s–1963)
- **Internet Archive** — texts, audio, movies, images, software, web captures
- **HathiTrust** — digitized research-library volumes (identifier lookup)
- **Wikipedia** — encyclopedia article search (REST API)
- **FEC (OpenFEC)** — federal candidate/committee campaign-finance records
- **SEC EDGAR** — full-text search of company filings since 2001
- **Federal Register** — rules, proposed rules, notices, presidential documents
- **County property records (NY/FL)** — link-out to official county deed/assessment searches
- **Business registries (NY/DE/FL)** — link-out to official entity searches

Zero dependencies. The MCP stdio transport (newline-delimited JSON-RPC 2.0) is
implemented directly in [`src/server.js`](src/server.js), so there is nothing to
install beyond Node.js 18+ — no SDK, no build step.

## Tools

| Tool | Source | API key | What it does |
| --- | --- | --- | --- |
| `loc_search` | [Library of Congress](https://www.loc.gov/apis/) | None | Search LOC digital collections, optionally restricted to one format (`photos`, `maps`, `newspapers`, `books`, `manuscripts`, `audio`, `film-and-videos`, `notated-music`). |
| `dpla_search` | [DPLA](https://pro.dp.la/developers) | `DPLA_API_KEY` (required) | Search DPLA items across U.S. libraries, archives, and museums. |
| `courtlistener_search` | [CourtListener](https://www.courtlistener.com/help/api/rest/) | `COURTLISTENER_TOKEN` (optional, higher rate limits) | Search opinions (`o`), RECAP documents (`r`), dockets (`d`), or people/judges (`p`). Supports CourtListener query syntax. |
| `census_data` | [Census Bureau](https://www.census.gov/data/developers/guidance/api-user-guide.html) | `CENSUS_API_KEY` (optional, higher rate limits) | Fetch variables for a geography from a dataset/year (defaults to ACS 5-year). Returns records keyed by variable code. |
| `nara_search` | [NARA Catalog](https://catalog.archives.gov/api/v2/api-docs/) | `NARA_API_KEY` (required) | Search federal records descriptions (boolean/wildcard/phrase queries). Returns NAID, title, level, record group, and catalog URL. |
| `smithsonian_search` | [Smithsonian Open Access](https://www.si.edu/openaccess/devtools) | `SMITHSONIAN_API_KEY` (required) | Search CC0 Smithsonian records/media; supports fielded queries (e.g. `online_media_type:Images AND unit_code:SAAM`). |
| `europeana_search` | [Europeana](https://pro.europeana.eu/page/search) | `EUROPEANA_API_KEY` (required) | Search European cultural-heritage records; Lucene/fielded query syntax. |
| `congress_search` | [Congress.gov API](https://api.congress.gov/) | `CONGRESS_API_KEY` (required) | List bills/resolutions or members, narrowed by Congress number and bill type. No upstream keyword search; optional `query` filters the fetched page. |
| `chronicling_america_search` | [Chronicling America](https://www.loc.gov/collections/chronicling-america/) | None | Full-text search historic newspaper pages; optional `start_date`/`end_date`. |
| `internet_archive_search` | [Internet Archive](https://archive.org/advancedsearch.php) | None | Search IA catalog; Lucene syntax, optional `mediatype`/`sort`. |
| `hathitrust_search` | [HathiTrust Bibliographic API](https://www.hathitrust.org/member-libraries/resources-for-librarians/data-resources/bibliographic-api/) | None | Look up records/volumes by ISBN/OCLC/LCCN/ISSN/htid/record number (no upstream keyword search). |
| `wikipedia_search` | [Wikipedia REST API](https://en.wikipedia.org/w/rest.php/v1/) | None | Search Wikipedia articles (optional `language`). |
| `fec_search` | [OpenFEC](https://api.open.fec.gov/developers/) | `FEC_API_KEY` (required, free api.data.gov key) | Search federal candidates or committees by name. |
| `sec_edgar_search` | [SEC EDGAR full-text](https://www.sec.gov/edgar/search/) | None (declared User-Agent; override via `SEC_EDGAR_USER_AGENT`) | Full-text search filings since 2001; optional `forms`, date range. |
| `federal_register_search` | [Federal Register API](https://www.federalregister.gov/developers/documentation/api/v1) | None | Search rules/notices/presidential documents; optional date range. |
| `property_records_links` | Official NY/FL county searches | None | **Link-out only** — no free property API exists; returns official county deed/assessment search URLs (NYC ACRIS, Miami-Dade, Broward, …) with guidance. |
| `business_registry_links` | Official NY DOS / Delaware / FL Sunbiz searches | None | **Link-out only** — registries have no free search API; returns official entity-search URLs with guidance. |
| `fred_series` | [FRED](https://fred.stlouisfed.org/docs/api/fred/) | `FRED_API_KEY` (required) | Fetch observations for a series (e.g. `UNRATE`, `CPIAUCSL`, `DGS10`), with optional date range, limit, and sort order. Missing values come back as `null`. |

All tools are read-only, validate their arguments, time out after 15 seconds (45 seconds with one retry for the slower loc.gov-backed Library of Congress and Chronicling America tools), and
return normalized JSON. If a required key is missing, the tool returns a clear
error naming the environment variable and where to get a free key — it never
crashes the server, and keys are redacted from any error message.

## API keys

Keys are read **only** from environment variables; nothing is stored in the repo.

| Variable | Required for | Get a free key |
| --- | --- | --- |
| `DPLA_API_KEY` | `dpla_search` | <https://pro.dp.la/developers/api-key> |
| `COURTLISTENER_TOKEN` | `courtlistener_search` (optional) | <https://www.courtlistener.com/profile/api-token/> |
| `CENSUS_API_KEY` | `census_data` (optional) | <https://api.census.gov/data/key_signup.html> |
| `FRED_API_KEY` | `wikipedia_search` | [Wikipedia REST API](https://en.wikipedia.org/w/rest.php/v1/) | None | Search Wikipedia articles (optional `language`). |
| `fec_search` | [OpenFEC](https://api.open.fec.gov/developers/) | `FEC_API_KEY` (required, free api.data.gov key) | Search federal candidates or committees by name. |
| `sec_edgar_search` | [SEC EDGAR full-text](https://www.sec.gov/edgar/search/) | None (declared User-Agent; override via `SEC_EDGAR_USER_AGENT`) | Full-text search filings since 2001; optional `forms`, date range. |
| `federal_register_search` | [Federal Register API](https://www.federalregister.gov/developers/documentation/api/v1) | None | Search rules/notices/presidential documents; optional date range. |
| `property_records_links` | Official NY/FL county searches | None | **Link-out only** — no free property API exists; returns official county deed/assessment search URLs (NYC ACRIS, Miami-Dade, Broward, …) with guidance. |
| `business_registry_links` | Official NY DOS / Delaware / FL Sunbiz searches | None | **Link-out only** — registries have no free search API; returns official entity-search URLs with guidance. |
| `fred_series` | <https://fredaccount.stlouisfed.org/apikeys> |
| `NARA_API_KEY` | `nara_search` | Email <Catalog_API@nara.gov>; see <https://www.archives.gov/research/catalog/help/api-getting-started> |
| `SMITHSONIAN_API_KEY` | `smithsonian_search` | <https://api.data.gov/signup/> |
| `EUROPEANA_API_KEY` | `europeana_search` | <https://pro.europeana.eu/page/get-api> |
| `CONGRESS_API_KEY` | `congress_search` | <https://api.congress.gov/sign-up/> |
| `FEC_API_KEY` | `fec_search` | <https://api.data.gov/signup/> (same key as Smithsonian/Congress.gov) |
| `SEC_EDGAR_USER_AGENT` | `sec_edgar_search` (optional) | Not a key — declare `Name contact@example.com` per SEC fair-access policy |

`loc_search`, `chronicling_america_search`, `internet_archive_search`, `hathitrust_search`, `wikipedia_search`, `sec_edgar_search`, `federal_register_search`, `property_records_links`, and `business_registry_links` need no key at all, so the server is useful immediately.

## Install

Requires Node.js 18 or newer (for the built-in `fetch`).

```bash
git clone <this-repo-url> public-records-mcp
cd public-records-mcp
npm test        # optional: runs the mocked test suite, fully offline
```

There is no `npm install` step — the package has zero dependencies.

### Claude Desktop

Add this to your `claude_desktop_config.json`
(see also [`examples/claude-desktop-config.json`](examples/claude-desktop-config.json)):

```json
{
  "mcpServers": {
    "public-records": {
      "command": "node",
      "args": ["/absolute/path/to/public-records-mcp/bin/public-records-mcp.js"],
      "env": {
        "DPLA_API_KEY": "your-dpla-key",
        "COURTLISTENER_TOKEN": "your-courtlistener-token",
        "CENSUS_API_KEY": "your-census-key",
        "FRED_API_KEY": "your-fred-key",
        "NARA_API_KEY": "your-nara-key",
        "SMITHSONIAN_API_KEY": "your-smithsonian-key",
        "EUROPEANA_API_KEY": "your-europeana-key",
        "CONGRESS_API_KEY": "your-congress-key",
        "FEC_API_KEY": "your-api-data-gov-key"
      }
    }
  }
}
```

### Claude Code

```bash
claude mcp add public-records \
  -e DPLA_API_KEY=your-dpla-key \
  -e FRED_API_KEY=your-fred-key \
  -- node /absolute/path/to/public-records-mcp/bin/public-records-mcp.js
```

Any other MCP client that speaks stdio works the same way: run
`node bin/public-records-mcp.js` (or `npm start`) with the key variables in its
environment.

## Usage

Once connected, just ask in natural language — the model picks the tool:

- “Search the Library of Congress for 1870 maps of Chester County, South Carolina.”
- “Find DPLA items about Freedmen's Bureau labor contracts.”
- “Search CourtListener for recent Third Circuit opinions mentioning qualified immunity.”
- “What's the total population of every Pennsylvania county in the 2023 ACS 5-year data?”
- “Search the National Archives Catalog for Freedmen's Bureau labor contracts in Chester County.”
- “Search Smithsonian Open Access for CC0 portraits of Frederick Douglass.”
- “Find Europeana records of Vermeer paintings held by the Rijksmuseum.”
- “List the latest House bills in the 119th Congress.”
- “Search Chronicling America for newspaper mentions of John Smith in Chester County, 1865–1870.”
- “Find Internet Archive texts on South Carolina genealogy.”
- “Look up OCLC 424023 in HathiTrust — is there a full-view copy?”
- “Pull monthly UNRATE from FRED since 2020 and chart the trend.”

See [`examples/prompts.md`](examples/prompts.md) for more, and
[`examples/node-client.mjs`](examples/node-client.mjs) for a minimal programmatic
client that spawns the server and calls `tools/list` / `tools/call` over stdio.

### Tool arguments at a glance

```jsonc
// loc_search
{ "query": "Chester County South Carolina", "format": "maps", "limit": 10, "page": 1 }

// dpla_search
{ "query": "Freedmen's Bureau labor contract", "limit": 10, "page": 1 }

// courtlistener_search
{ "query": "\"qualified immunity\"", "type": "o", "limit": 10, "order_by": "dateFiled desc" }

// census_data  (B01003_001E = total population in the ACS)
{ "year": 2023, "dataset": "acs/acs5",
  "variables": ["NAME", "B01003_001E"],
  "for_geography": "county:*", "in_geography": "state:42" }

// nara_search
{ "query": "Freedmen's Bureau labor contract", "limit": 10 }

// smithsonian_search
{ "query": "Frederick Douglass AND online_media_type:Images", "limit": 10 }

// europeana_search
{ "query": "Vermeer", "limit": 10, "start": 1 }

// congress_search  (resource: "bills" | "members")
{ "resource": "bills", "congress": 119, "bill_type": "hr", "limit": 20 }

// chronicling_america_search
{ "query": "John Smith Chester", "start_date": "1865-01-01", "end_date": "1870-12-31" }

// internet_archive_search
{ "query": "South Carolina genealogy", "mediatype": "texts", "sort": "downloads desc" }

// hathitrust_search  (identifier lookup; no keyword search upstream)
{ "id_type": "oclc", "identifier": "424023" }

// fred_series
{ "series_id": "UNRATE", "observation_start": "2020-01-01", "sort_order": "asc" }

// wikipedia_search
{ "query": "Frederick Douglass", "language": "en", "limit": 10 }

// fec_search  (resource: "candidates" | "committees")
{ "query": "Jane Smith", "resource": "candidates", "limit": 10 }

// sec_edgar_search
{ "query": "\"climate risk\"", "forms": "10-K", "start_date": "2024-01-01" }

// federal_register_search
{ "query": "PFAS drinking water", "limit": 10 }

// property_records_links  (link-out guidance; no API exists)
{ "state": "FL", "county": "Miami-Dade" }

// business_registry_links  (link-out guidance; no API exists)
{ "state": "DE", "query": "Example LLC" }
```

## Development

```bash
npm test    # node --test; all upstream APIs are mocked, no network or keys needed
```

Layout:

```
bin/public-records-mcp.js   executable entry point (stdio server)
src/server.js               MCP JSON-RPC protocol handling
src/tools.js                tool schemas + API handlers (injectable fetch/env)
src/index.js                library exports
test/                       node:test suites with mocked fetch
examples/                   client config, prompts, programmatic client
```

Handlers accept an injected `fetchImpl` and `env`, which is how the tests run
offline — and how you can embed the tools in your own code:

```js
import { callTool } from "public-records-mcp";

const result = await callTool("loc_search", { query: "Sanborn maps" });
```

## Notes & limits

- Results are normalized summaries (title, date, URL, provider, …), not full
  upstream payloads. Follow the returned URLs for complete records.
- Upstream rate limits apply; the optional CourtListener and Census keys raise
  theirs. Please be a good citizen of these free public APIs.
- This project is not affiliated with the Library of Congress, DPLA, Free Law
  Project, the Census Bureau, the Federal Reserve, the National Archives, the
  Smithsonian Institution, Europeana, Congress.gov, the Internet Archive, HathiTrust, Wikimedia, the FEC, the SEC, or the Federal Register.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Bug reports and new-source proposals are welcome.

## License

[MIT](LICENSE) © Hunter Christian Smith
