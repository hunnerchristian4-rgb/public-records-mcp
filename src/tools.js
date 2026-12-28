/**
 * Tool definitions and handlers for public-records-mcp.
 *
 * Every handler is read-only, takes plain JSON arguments, and returns a
 * plain JSON-serializable object. Network access goes through an injectable
 * `fetchImpl` and credentials through an injectable `env` object so tests
 * can run fully offline with mocked responses.
 */

export class ToolError extends Error {
  constructor(message) {
    super(message);
    this.name = "ToolError";
  }
}

const USER_AGENT = "public-records-mcp/0.1.0 (+https://github.com/)";
const DEFAULT_TIMEOUT_MS = 15_000;
// loc.gov is slow (frequently >15s for search JSON), so LOC-backed tools
// get a longer timeout and one retry on timeout/network/5xx.
const LOC_TIMEOUT_MS = 45_000;

/* ------------------------------------------------------------------ */
/* Tool schemas (advertised via tools/list)                            */
/* ------------------------------------------------------------------ */

export const TOOL_DEFINITIONS = [
  {
    name: "loc_search",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    description:
      "Search the Library of Congress digital collections (books, photos, maps, " +
      "newspapers, manuscripts, audio, and more). No API key required.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Search terms, e.g. \"Chester County South Carolina 1870\".",
        },
        format: {
          type: "string",
          enum: [
            "all",
            "photos",
            "maps",
            "newspapers",
            "books",
            "manuscripts",
            "audio",
            "film-and-videos",
            "notated-music",
          ],
          default: "all",
          description: "Restrict results to one LOC format collection.",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 100,
          default: 10,
          description: "Maximum number of results to return (1-100).",
        },
        page: {
          type: "integer",
          minimum: 1,
          default: 1,
          description: "Result page to fetch (1-based).",
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "dpla_search",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    description:
      "Search the Digital Public Library of America (DPLA), which aggregates " +
      "metadata from libraries, archives, and museums across the United States. " +
      "Requires the DPLA_API_KEY environment variable.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Search terms, e.g. \"Freedmen's Bureau labor contract\".",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 100,
          default: 10,
          description: "Maximum number of results to return (1-100).",
        },
        page: {
          type: "integer",
          minimum: 1,
          default: 1,
          description: "Result page to fetch (1-based).",
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "courtlistener_search",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    description:
      "Search CourtListener (Free Law Project) for court opinions, RECAP/PACER " +
      "dockets and documents, and judges. Works without a token at lower rate " +
      "limits; set COURTLISTENER_TOKEN for higher limits.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description:
            "Search terms. Supports CourtListener/Lucene syntax, e.g. " +
            "\"qualified immunity\" or 'caseName:\"Brown v. Board\"'.",
        },
        type: {
          type: "string",
          enum: ["o", "r", "d", "p"],
          default: "o",
          description:
            "Result type: o = opinions, r = RECAP documents, d = dockets, p = people (judges).",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 100,
          default: 10,
          description: "Maximum number of results to return (1-100).",
        },
        order_by: {
          type: "string",
          description:
            "Optional sort, e.g. \"score desc\" (default) or \"dateFiled desc\".",
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "census_data",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    description:
      "Fetch U.S. Census Bureau data (ACS, decennial census, and other datasets) " +
      "for a set of variables and a geography. Works without a key at lower rate " +
      "limits; set CENSUS_API_KEY for higher limits.",
    inputSchema: {
      type: "object",
      properties: {
        year: {
          type: "integer",
          minimum: 1790,
          maximum: 2100,
          description: "Data year, e.g. 2023 for the 2023 ACS 5-year estimates.",
        },
        dataset: {
          type: "string",
          default: "acs/acs5",
          description:
            "Census dataset path, e.g. \"acs/acs5\", \"acs/acs1\", or \"dec/pl\".",
        },
        variables: {
          type: "array",
          items: { type: "string" },
          minItems: 1,
          description:
            "Variable codes to fetch, e.g. [\"NAME\", \"B01003_001E\"] " +
            "(NAME and total population in the ACS).",
        },
        for_geography: {
          type: "string",
          description:
            "The Census API \"for\" geography clause, e.g. \"state:*\", " +
            "\"county:*\", or \"place:61000\".",
        },
        in_geography: {
          type: "string",
          description:
            "Optional Census API \"in\" clause narrowing the geography, " +
            "e.g. \"state:42\" for counties within Pennsylvania.",
        },
      },
      required: ["year", "variables", "for_geography"],
      additionalProperties: false,
    },
  },
  {
    name: "fred_series",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    description:
      "Fetch observations for a FRED (Federal Reserve Economic Data, St. Louis Fed) " +
      "time series, e.g. UNRATE (unemployment rate) or CPIAUCSL (consumer price index). " +
      "Requires the FRED_API_KEY environment variable.",
    inputSchema: {
      type: "object",
      properties: {
        series_id: {
          type: "string",
          description: "FRED series ID, e.g. \"UNRATE\", \"CPIAUCSL\", or \"DGS10\".",
        },
        observation_start: {
          type: "string",
          pattern: "^\\d{4}-\\d{2}-\\d{2}$",
          description: "Earliest observation date (YYYY-MM-DD).",
        },
        observation_end: {
          type: "string",
          pattern: "^\\d{4}-\\d{2}-\\d{2}$",
          description: "Latest observation date (YYYY-MM-DD).",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 100000,
          description: "Maximum number of observations to return.",
        },
        sort_order: {
          type: "string",
          enum: ["asc", "desc"],
          default: "asc",
          description: "Sort observations by date ascending or descending.",
        },
      },
      required: ["series_id"],
      additionalProperties: false,
    },
  },
  {
    name: "nara_search",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    description:
      "Search the U.S. National Archives Catalog (NARA) — descriptions of federal " +
      "records, photographs, film, maps, and artifacts from every agency and " +
      "presidential library, including Freedmen's Bureau records. Supports boolean " +
      "operators (AND, OR, NOT), wildcards (*), and exact phrases. " +
      "Requires the NARA_API_KEY environment variable.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Search terms, e.g. \"Freedmen's Bureau labor contract Chester\".",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 100,
          default: 10,
          description: "Maximum number of results to return (1-100).",
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "smithsonian_search",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    description:
      "Search Smithsonian Open Access — millions of CC0 records and media from all " +
      "Smithsonian museums and research units. Supports fielded queries, e.g. " +
      "\"online_media_type:Images AND unit_code:SAAM\". " +
      "Requires the SMITHSONIAN_API_KEY environment variable.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Search terms, e.g. \"Frederick Douglass portrait\".",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 100,
          default: 10,
          description: "Maximum number of results to return (1-100).",
        },
        start: {
          type: "integer",
          minimum: 0,
          default: 0,
          description: "Result offset to start from (0-based).",
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "europeana_search",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    description:
      "Search Europeana — tens of millions of digitized cultural-heritage records " +
      "from European libraries, museums, and archives. Supports Lucene syntax and " +
      "fielded queries (who:, what:, when:, where:, title:). " +
      "Requires the EUROPEANA_API_KEY environment variable.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Search terms, e.g. \"Vermeer\" or \"who:\\\"Rembrandt\\\"\".",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 100,
          default: 10,
          description: "Maximum number of results to return (1-100).",
        },
        start: {
          type: "integer",
          minimum: 1,
          default: 1,
          description: "First result to return (1-based; start + limit must be <= 1000).",
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "congress_search",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    description:
      "Browse U.S. Congress data from Congress.gov: bills/resolutions or members, " +
      "optionally narrowed by Congress number and bill type. The upstream API has " +
      "no keyword search, so an optional query filters titles/names within the " +
      "fetched page only. Requires the CONGRESS_API_KEY environment variable.",
    inputSchema: {
      type: "object",
      properties: {
        resource: {
          type: "string",
          enum: ["bills", "members"],
          default: "bills",
          description: "What to list: bills (incl. resolutions) or members of Congress.",
        },
        query: {
          type: "string",
          description:
            "Optional case-insensitive filter on bill title or member name, " +
            "applied to the fetched page only (upstream has no keyword search).",
        },
        congress: {
          type: "integer",
          minimum: 1,
          maximum: 999,
          description: "Congress number, e.g. 119 for the 119th Congress.",
        },
        bill_type: {
          type: "string",
          enum: ["hr", "s", "hjres", "sjres", "hconres", "sconres", "hres", "sres"],
          description: "Bill type filter (bills only; requires congress).",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 250,
          default: 20,
          description: "Maximum number of results to return (1-250).",
        },
        offset: {
          type: "integer",
          minimum: 0,
          default: 0,
          description: "Result offset to start from (0-based).",
        },
      },
      required: [],
      additionalProperties: false,
    },
  },
  {
    name: "chronicling_america_search",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    description:
      "Full-text search Chronicling America, the Library of Congress archive of " +
      "historic U.S. newspaper pages (1770s-1963). No API key required. " +
      "Returns matching pages with newspaper title, date, place, and OCR snippet.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search terms, e.g. \"John Smith Chester\"." },
        limit: { type: "integer", minimum: 1, maximum: 100, default: 10, description: "Maximum results (1-100)." },
        page: { type: "integer", minimum: 1, default: 1, description: "Result page (1-based)." },
        start_date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "Earliest issue date (YYYY-MM-DD)." },
        end_date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "Latest issue date (YYYY-MM-DD)." },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "internet_archive_search",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    description:
      "Search the Internet Archive catalog (texts, audio, movies, images, software, " +
      "web captures). No API key required. Supports Lucene syntax, e.g. " +
      "\"mediatype:texts AND subject:genealogy\" or \"creator:\\\"Twain, Mark\\\"\".",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search terms or Lucene query." },
        mediatype: { type: "string", enum: ["texts","audio","movies","image","software","web","data","collection"], description: "Restrict to one media type." },
        sort: { type: "string", description: "Optional sort, e.g. \"downloads desc\" or \"publicdate asc\"." },
        limit: { type: "integer", minimum: 1, maximum: 100, default: 10, description: "Maximum results (1-100)." },
        page: { type: "integer", minimum: 1, default: 1, description: "Result page (1-based)." },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "hathitrust_search",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    description:
      "Look up HathiTrust Digital Library records/volumes via the Bibliographic API. " +
      "HathiTrust offers no keyword-search API: lookup is by standard identifier " +
      "(ISBN, OCLC, LCCN, ISSN, HathiTrust item ID, or record number). Get an " +
      "identifier from loc_search first if you only have a title/author. No API key required.",
    inputSchema: {
      type: "object",
      properties: {
        id_type: { type: "string", enum: ["isbn","oclc","lccn","issn","htid","recordnumber"], description: "Identifier type." },
        identifier: { type: "string", description: "Identifier value, e.g. ISBN \"0030110408\" or htid \"mdp.39015058510069\"." },
      },
      required: ["id_type", "identifier"],
      additionalProperties: false,
    },
  },
  {
    name: "wikipedia_search",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    description:
      "Search Wikipedia articles (REST API). No API key required. " +
      "PRIVACY: " + "Public figures and public records only: do not use this to profile private individuals or to collect personal data about living people who are not public figures.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search terms, e.g. \"Frederick Douglass\"." },
        language: { type: "string", default: "en", description: "Wikipedia language code, e.g. \"en\", \"es\", \"de\"." },
        limit: { type: "integer", minimum: 1, maximum: 100, default: 10, description: "Maximum results (1-100)." },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "fec_search",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    description:
      "Search Federal Election Commission (OpenFEC) candidate and committee records. " +
      "Requires the FEC_API_KEY environment variable (free api.data.gov key; the same " +
      "key works for Smithsonian/Congress.gov). PRIVACY: " + "Public figures and public records only: do not use this to profile private individuals or to collect personal data about living people who are not public figures. " +
      "FEC contributor data may not be used for commercial purposes or solicitation.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Candidate or committee name to search." },
        resource: { type: "string", enum: ["candidates", "committees"], default: "candidates", description: "Search candidates or committees." },
        limit: { type: "integer", minimum: 1, maximum: 100, default: 10, description: "Maximum results (1-100)." },
        page: { type: "integer", minimum: 1, default: 1, description: "Result page (1-based)." },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "sec_edgar_search",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    description:
      "Full-text search SEC EDGAR filings since 2001 (efts.sec.gov). No API key " +
      "required; a descriptive User-Agent is sent per SEC fair-access policy " +
      "(override with SEC_EDGAR_USER_AGENT, format \"Name contact@example.com\"). " +
      "PRIVACY: " + "Public figures and public records only: do not use this to profile private individuals or to collect personal data about living people who are not public figures.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Full-text search terms; wrap in quotes for an exact phrase." },
        forms: { type: "string", description: "Optional comma-separated form types, e.g. \"10-K,8-K\"." },
        start_date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "Earliest filing date (YYYY-MM-DD)." },
        end_date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "Latest filing date (YYYY-MM-DD)." },
        limit: { type: "integer", minimum: 1, maximum: 100, default: 10, description: "Maximum results (1-100; upstream returns up to 100/page)." },
        offset: { type: "integer", minimum: 0, default: 0, description: "Result offset (upstream \"from\")." },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "federal_register_search",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    description:
      "Search the Federal Register (rules, proposed rules, notices, presidential " +
      "documents) via federalregister.gov. No API key required. " +
      "PRIVACY: " + "Public figures and public records only: do not use this to profile private individuals or to collect personal data about living people who are not public figures.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search terms." },
        limit: { type: "integer", minimum: 1, maximum: 100, default: 10, description: "Maximum results (1-100)." },
        page: { type: "integer", minimum: 1, default: 1, description: "Result page (1-based)." },
        start_date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "Earliest publication date (YYYY-MM-DD)." },
        end_date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "Latest publication date (YYYY-MM-DD)." },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "property_records_links",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description:
      "Link-out guidance for official county property records (deeds, tax/assessment) " +
      "in New York and Florida. HONEST NOTE: there is no free nationwide property " +
      "API — records live with each county recorder/assessor — so this tool returns " +
      "official county/state search URLs plus how to use them; it does not fetch " +
      "records. PRIVACY: " + "Public figures and public records only: do not use this to profile private individuals or to collect personal data about living people who are not public figures.",
    inputSchema: {
      type: "object",
      properties: {
        state: { type: "string", enum: ["NY", "FL"], description: "State whose official property searches to return." },
        county: { type: "string", description: "Optional county name to narrow the links, e.g. \"Miami-Dade\" or \"Kings\"." },
        query: { type: "string", description: "Optional name/address to search for once you open a link (echoed in guidance only; never sent anywhere by this tool)." },
      },
      required: ["state"],
      additionalProperties: false,
    },
  },
  {
    name: "business_registry_links",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description:
      "Link-out guidance for official business-entity registries: New York Dept. of " +
      "State and Delaware Division of Corporations (plus Florida Sunbiz). HONEST NOTE: " +
      "these registries offer no free public search API, so this tool returns the " +
      "official search URLs plus how to use them; it does not fetch records. " +
      "PRIVACY: " + "Public figures and public records only: do not use this to profile private individuals or to collect personal data about living people who are not public figures.",
    inputSchema: {
      type: "object",
      properties: {
        state: { type: "string", enum: ["NY", "DE", "FL"], description: "State registry to return links for." },
        query: { type: "string", description: "Optional entity name to search for once you open a link (echoed in guidance only; never sent anywhere by this tool)." },
      },
      required: ["state"],
      additionalProperties: false,
    },
  },
];

/* ------------------------------------------------------------------ */
/* Validation helpers                                                  */
/* ------------------------------------------------------------------ */

function requireString(args, field) {
  const value = args?.[field];
  if (typeof value !== "string" || value.trim() === "") {
    throw new ToolError(`"${field}" is required and must be a non-empty string.`);
  }
  return value.trim();
}

function optionalInt(args, field, { min, max, fallback } = {}) {
  const value = args?.[field];
  if (value === undefined || value === null) return fallback;
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new ToolError(`"${field}" must be an integer between ${min} and ${max}.`);
  }
  return value;
}

function optionalEnum(args, field, allowed, fallback) {
  const value = args?.[field];
  if (value === undefined || value === null) return fallback;
  if (!allowed.includes(value)) {
    throw new ToolError(`"${field}" must be one of: ${allowed.join(", ")}.`);
  }
  return value;
}

function requireKey(env, name, signupUrl) {
  const value = env?.[name];
  if (typeof value !== "string" || value.trim() === "") {
    throw new ToolError(
      `Missing API key: set the ${name} environment variable to use this tool. ` +
        `Get a free key at ${signupUrl} and add it to your MCP server config's "env" block.`,
    );
  }
  return value.trim();
}

function asArray(value) {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function firstString(value) {
  const [first] = asArray(value);
  return typeof first === "string" ? first : undefined;
}

/* ------------------------------------------------------------------ */
/* HTTP helper                                                         */
/* ------------------------------------------------------------------ */

/** Strip credential query parameters so keys never leak into error text. */
export function redactUrl(url) {
  try {
    const parsed = new URL(url);
    for (const param of ["api_key", "key", "token", "wskey"]) {
      if (parsed.searchParams.has(param)) parsed.searchParams.set(param, "REDACTED");
    }
    return parsed.toString();
  } catch {
    return String(url);
  }
}

async function fetchJson(url, { fetchImpl, headers = {}, source, timeoutMs = DEFAULT_TIMEOUT_MS, retries = 0 }) {
  let response;
  for (let attempt = 0; ; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      response = await fetchImpl(url, {
        method: "GET",
        headers: { Accept: "application/json", "User-Agent": USER_AGENT, ...headers },
        signal: controller.signal,
      });
    } catch (error) {
      clearTimeout(timer);
      if (attempt < retries) continue; // timeout / network: retry once
      const reason =
        error?.name === "AbortError"
          ? `request timed out after ${timeoutMs / 1000}s`
          : error?.message || "network error";
      throw new ToolError(`${source} request failed (${reason}): ${redactUrl(url)}`);
    }
    clearTimeout(timer);
    if (!response.ok && response.status >= 500 && attempt < retries) continue;
    break;
  }

  if (!response.ok) {
    let detail = "";
    try {
      detail = (await response.text()).slice(0, 300).trim();
    } catch {
      /* body unreadable; status alone is enough */
    }
    throw new ToolError(
      `${source} API returned HTTP ${response.status}` +
        (detail ? `: ${detail}` : "") +
        ` (${redactUrl(url)})`,
    );
  }

  try {
    return await response.json();
  } catch {
    throw new ToolError(`${source} API returned a non-JSON response (${redactUrl(url)}).`);
  }
}

/* ------------------------------------------------------------------ */
/* Handlers                                                            */
/* ------------------------------------------------------------------ */

async function locSearch(args, { fetchImpl }) {
  const query = requireString(args, "query");
  const format = optionalEnum(
    args,
    "format",
    TOOL_DEFINITIONS[0].inputSchema.properties.format.enum,
    "all",
  );
  const limit = optionalInt(args, "limit", { min: 1, max: 100, fallback: 10 });
  const page = optionalInt(args, "page", { min: 1, max: 100000, fallback: 1 });

  const path = format === "all" ? "search" : format;
  const url = new URL(`https://www.loc.gov/${path}/`);
  url.searchParams.set("q", query);
  url.searchParams.set("fo", "json");
  url.searchParams.set("c", String(limit));
  url.searchParams.set("sp", String(page));
  url.searchParams.set("at", "results,pagination"); // slim payload: faster loc.gov response

  const data = await fetchJson(url.toString(), { fetchImpl, source: "Library of Congress", timeoutMs: LOC_TIMEOUT_MS, retries: 1 });
  const results = asArray(data.results).map((item) => ({
    id: item.id,
    title: item.title,
    date: item.date,
    url: item.url,
    description: asArray(item.description).join(" ") || undefined,
    subjects: asArray(item.subject).slice(0, 10),
    contributors: asArray(item.contributor).slice(0, 10),
    formats: asArray(item.original_format),
  }));

  return {
    source: "Library of Congress",
    query,
    format,
    page,
    total: data.pagination?.of ?? results.length,
    results,
  };
}

async function dplaSearch(args, { fetchImpl, env }) {
  const query = requireString(args, "query");
  const limit = optionalInt(args, "limit", { min: 1, max: 100, fallback: 10 });
  const page = optionalInt(args, "page", { min: 1, max: 100000, fallback: 1 });
  const apiKey = requireKey(env, "DPLA_API_KEY", "https://pro.dp.la/developers/api-key");

  const url = new URL("https://api.dp.la/v2/items");
  url.searchParams.set("q", query);
  url.searchParams.set("page_size", String(limit));
  url.searchParams.set("page", String(page));
  url.searchParams.set("api_key", apiKey);

  const data = await fetchJson(url.toString(), { fetchImpl, source: "DPLA" });
  const results = asArray(data.docs).map((doc) => {
    const resource = doc.sourceResource ?? {};
    return {
      id: doc.id,
      title: firstString(resource.title),
      creator: asArray(resource.creator),
      date: resource.date?.displayDate ?? firstString(resource.date),
      description: asArray(resource.description).join(" ") || undefined,
      url: doc.isShownAt,
      provider: doc.provider?.name,
      data_provider: doc.dataProvider,
    };
  });

  return { source: "DPLA", query, page, total: data.count ?? results.length, results };
}

async function courtlistenerSearch(args, { fetchImpl, env }) {
  const query = requireString(args, "query");
  const type = optionalEnum(args, "type", ["o", "r", "d", "p"], "o");
  const limit = optionalInt(args, "limit", { min: 1, max: 100, fallback: 10 });

  const url = new URL("https://www.courtlistener.com/api/rest/v4/search/");
  url.searchParams.set("q", query);
  url.searchParams.set("type", type);
  url.searchParams.set("page_size", String(limit));
  if (typeof args?.order_by === "string" && args.order_by.trim() !== "") {
    url.searchParams.set("order_by", args.order_by.trim());
  }

  const headers = {};
  const token = env?.COURTLISTENER_TOKEN;
  if (typeof token === "string" && token.trim() !== "") {
    headers.Authorization = `Token ${token.trim()}`;
  }

  const data = await fetchJson(url.toString(), {
    fetchImpl,
    headers,
    source: "CourtListener",
  });
  const results = asArray(data.results)
    .slice(0, limit)
    .map((item) => ({
      id: item.id ?? item.cluster_id ?? item.docket_id,
      case_name: item.caseName ?? item.case_name,
      court: item.court ?? item.court_id,
      date_filed: item.dateFiled ?? item.date_filed,
      citation: asArray(item.citation),
      snippet: typeof item.snippet === "string" ? item.snippet.replace(/<[^>]+>/g, "") : undefined,
      url: item.absolute_url
        ? new URL(item.absolute_url, "https://www.courtlistener.com").toString()
        : undefined,
    }));

  return {
    source: "CourtListener",
    query,
    type,
    total: data.count ?? results.length,
    authenticated: Boolean(headers.Authorization),
    results,
  };
}

async function censusData(args, { fetchImpl, env }) {
  const year = optionalInt(args, "year", { min: 1790, max: 2100, fallback: undefined });
  if (year === undefined) throw new ToolError('"year" is required and must be an integer.');
  const dataset =
    typeof args?.dataset === "string" && args.dataset.trim() !== ""
      ? args.dataset.trim().replace(/^\/+|\/+$/g, "")
      : "acs/acs5";
  if (!/^[a-z0-9/_-]+$/i.test(dataset)) {
    throw new ToolError('"dataset" must be a Census dataset path like "acs/acs5".');
  }
  const variables = args?.variables;
  if (
    !Array.isArray(variables) ||
    variables.length === 0 ||
    variables.some((v) => typeof v !== "string" || v.trim() === "")
  ) {
    throw new ToolError('"variables" is required and must be a non-empty array of strings.');
  }
  const forGeography = requireString(args, "for_geography");

  const url = new URL(`https://api.census.gov/data/${year}/${dataset}`);
  url.searchParams.set("get", variables.map((v) => v.trim()).join(","));
  url.searchParams.set("for", forGeography);
  if (typeof args?.in_geography === "string" && args.in_geography.trim() !== "") {
    url.searchParams.set("in", args.in_geography.trim());
  }
  const key = env?.CENSUS_API_KEY;
  if (typeof key === "string" && key.trim() !== "") {
    url.searchParams.set("key", key.trim());
  }

  const data = await fetchJson(url.toString(), { fetchImpl, source: "Census" });
  if (!Array.isArray(data) || data.length === 0 || !Array.isArray(data[0])) {
    throw new ToolError(
      "Census API returned no tabular data. Check the year, dataset, variables, and geography.",
    );
  }
  const [header, ...rows] = data;
  const records = rows.map((row) =>
    Object.fromEntries(header.map((column, index) => [column, row[index] ?? null])),
  );

  return {
    source: "U.S. Census Bureau",
    year,
    dataset,
    variables: header,
    authenticated: url.searchParams.has("key"),
    records,
  };
}

async function fredSeries(args, { fetchImpl, env }) {
  const seriesId = requireString(args, "series_id").toUpperCase();
  const sortOrder = optionalEnum(args, "sort_order", ["asc", "desc"], "asc");
  const limit = optionalInt(args, "limit", { min: 1, max: 100000, fallback: undefined });
  const apiKey = requireKey(
    env,
    "FRED_API_KEY",
    "https://fredaccount.stlouisfed.org/apikeys",
  );

  const url = new URL("https://api.stlouisfed.org/fred/series/observations");
  url.searchParams.set("series_id", seriesId);
  url.searchParams.set("api_key", apiKey);
  url.searchParams.set("file_type", "json");
  url.searchParams.set("sort_order", sortOrder);
  for (const field of ["observation_start", "observation_end"]) {
    const value = args?.[field];
    if (value === undefined || value === null) continue;
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new ToolError(`"${field}" must be a date in YYYY-MM-DD format.`);
    }
    url.searchParams.set(field, value);
  }
  if (limit !== undefined) url.searchParams.set("limit", String(limit));

  const data = await fetchJson(url.toString(), { fetchImpl, source: "FRED" });
  const observations = asArray(data.observations).map((obs) => ({
    date: obs.date,
    // FRED uses "." for missing values.
    value: obs.value === "." || obs.value === undefined ? null : Number(obs.value),
  }));

  return {
    source: "FRED (Federal Reserve Bank of St. Louis)",
    series_id: seriesId,
    units: data.units,
    count: data.count ?? observations.length,
    observation_start: data.observation_start,
    observation_end: data.observation_end,
    observations,
  };
}

async function naraSearch(args, { fetchImpl, env }) {
  const query = requireString(args, "query");
  const limit = optionalInt(args, "limit", { min: 1, max: 100, fallback: 10 });
  const apiKey = requireKey(
    env,
    "NARA_API_KEY",
    "https://www.archives.gov/research/catalog/help/api-getting-started (email Catalog_API@nara.gov)",
  );

  const url = new URL("https://catalog.archives.gov/api/v2/records/search");
  url.searchParams.set("q", query);
  url.searchParams.set("limit", String(limit));

  const data = await fetchJson(url.toString(), {
    fetchImpl,
    headers: { "x-api-key": apiKey },
    source: "NARA Catalog",
  });
  const hits = data.body?.hits ?? data.hits ?? {};
  const results = asArray(hits.hits).slice(0, limit).map((hit) => {
    const record = hit._source?.record ?? hit._source ?? hit;
    const naId = record.naId ?? record.na_id ?? record.id;
    return {
      na_id: naId,
      title: record.title,
      level_of_description: record.levelOfDescription,
      record_group_number: record.recordGroupNumber,
      url: naId ? `https://catalog.archives.gov/id/${naId}` : undefined,
    };
  });

  return {
    source: "U.S. National Archives Catalog (NARA)",
    query,
    total: hits.total?.value ?? hits.total ?? results.length,
    results,
  };
}

async function smithsonianSearch(args, { fetchImpl, env }) {
  const query = requireString(args, "query");
  const limit = optionalInt(args, "limit", { min: 1, max: 100, fallback: 10 });
  const start = optionalInt(args, "start", { min: 0, max: 100000, fallback: 0 });
  const apiKey = requireKey(env, "SMITHSONIAN_API_KEY", "https://api.data.gov/signup/");

  const url = new URL("https://api.si.edu/openaccess/api/v1.0/search");
  url.searchParams.set("q", query);
  url.searchParams.set("rows", String(limit));
  url.searchParams.set("start", String(start));
  url.searchParams.set("api_key", apiKey);

  const data = await fetchJson(url.toString(), {
    fetchImpl,
    source: "Smithsonian Open Access",
  });
  const response = data.response ?? {};
  const results = asArray(response.rows).slice(0, limit).map((row) => {
    const descriptive = row.content?.descriptiveNonRepeating ?? {};
    const media = asArray(descriptive.online_media?.media)[0];
    return {
      id: row.id ?? descriptive.record_ID,
      title: row.title ?? descriptive.title?.content,
      unit_code: row.unitCode ?? descriptive.unit_code,
      date: firstString(row.content?.indexedStructured?.date),
      url: descriptive.record_link ?? descriptive.guid,
      thumbnail: media?.thumbnail,
      media_url: media?.content,
    };
  });

  return {
    source: "Smithsonian Open Access",
    query,
    start,
    total: response.rowCount ?? results.length,
    results,
  };
}

async function europeanaSearch(args, { fetchImpl, env }) {
  const query = requireString(args, "query");
  const limit = optionalInt(args, "limit", { min: 1, max: 100, fallback: 10 });
  const start = optionalInt(args, "start", { min: 1, max: 1000, fallback: 1 });
  const apiKey = requireKey(
    env,
    "EUROPEANA_API_KEY",
    "https://pro.europeana.eu/page/get-api",
  );

  const url = new URL("https://api.europeana.eu/record/v2/search.json");
  url.searchParams.set("query", query);
  url.searchParams.set("rows", String(limit));
  url.searchParams.set("start", String(start));
  url.searchParams.set("wskey", apiKey);

  const data = await fetchJson(url.toString(), { fetchImpl, source: "Europeana" });
  const results = asArray(data.items).slice(0, limit).map((item) => ({
    id: item.id,
    title: firstString(item.title),
    creator: asArray(item.dcCreator),
    year: asArray(item.year),
    data_provider: asArray(item.dataProvider),
    country: asArray(item.country),
    rights: asArray(item.rights),
    url: item.guid,
    thumbnail: firstString(item.edmPreview),
  }));

  return {
    source: "Europeana",
    query,
    start,
    total: data.totalResults ?? results.length,
    results,
  };
}

async function congressSearch(args, { fetchImpl, env }) {
  const resource = optionalEnum(args, "resource", ["bills", "members"], "bills");
  const congress = optionalInt(args, "congress", { min: 1, max: 999, fallback: undefined });
  const billType = optionalEnum(
    args,
    "bill_type",
    ["hr", "s", "hjres", "sjres", "hconres", "sconres", "hres", "sres"],
    undefined,
  );
  const limit = optionalInt(args, "limit", { min: 1, max: 250, fallback: 20 });
  const offset = optionalInt(args, "offset", { min: 0, max: 10000000, fallback: 0 });
  const query =
    typeof args?.query === "string" && args.query.trim() !== ""
      ? args.query.trim()
      : undefined;
  if (billType && resource !== "bills") {
    throw new ToolError('"bill_type" only applies when "resource" is "bills".');
  }
  if (billType && congress === undefined) {
    throw new ToolError('"bill_type" requires "congress" (upstream path is /bill/{congress}/{billType}).');
  }
  const apiKey = requireKey(env, "CONGRESS_API_KEY", "https://api.congress.gov/sign-up/");

  const path =
    resource === "bills"
      ? `/v3/bill${congress ? `/${congress}` : ""}${billType ? `/${billType}` : ""}`
      : `/v3/member${congress ? `/congress/${congress}` : ""}`;
  const url = new URL(`https://api.congress.gov${path}`);
  url.searchParams.set("format", "json");
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("offset", String(offset));
  url.searchParams.set("api_key", apiKey);

  const data = await fetchJson(url.toString(), { fetchImpl, source: "Congress.gov" });
  let results =
    resource === "bills"
      ? asArray(data.bills).map((bill) => ({
          congress: bill.congress,
          type: bill.type,
          number: bill.number,
          title: bill.title,
          latest_action: bill.latestAction?.text,
          latest_action_date: bill.latestAction?.actionDate,
          update_date: bill.updateDate,
          url: bill.url,
        }))
      : asArray(data.members).map((member) => ({
          bioguide_id: member.bioguideId,
          name: member.name,
          party: member.partyName,
          state: member.state,
          district: member.district,
          update_date: member.updateDate,
          url: member.url,
        }));
  if (query) {
    const needle = query.toLowerCase();
    results = results.filter((r) =>
      String(resource === "bills" ? r.title : r.name).toLowerCase().includes(needle),
    );
  }

  return {
    source: "Congress.gov",
    resource,
    ...(query ? { query, query_scope: "fetched page only (no upstream keyword search)" } : {}),
    congress,
    offset,
    total: data.pagination?.count ?? results.length,
    results,
  };
}

async function chroniclingAmericaSearch(args, { fetchImpl }) {
  const query = requireString(args, "query");
  const limit = optionalInt(args, "limit", { min: 1, max: 100, fallback: 10 });
  const page = optionalInt(args, "page", { min: 1, max: 100000, fallback: 1 });
  const url = new URL("https://www.loc.gov/collections/chronicling-america/");
  url.searchParams.set("q", query);
  url.searchParams.set("fo", "json");
  url.searchParams.set("c", String(limit));
  url.searchParams.set("sp", String(page));
  url.searchParams.set("at", "results,pagination");
  for (const field of ["start_date", "end_date"]) {
    const value = args?.[field];
    if (value === undefined || value === null) continue;
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new ToolError(`"${field}" must be a date in YYYY-MM-DD format.`);
    }
    url.searchParams.set(field, value);
  }
  const data = await fetchJson(url.toString(), { fetchImpl, source: "Chronicling America", timeoutMs: LOC_TIMEOUT_MS, retries: 1 });
  const results = asArray(data.results).slice(0, limit).map((item) => ({
    id: item.id,
    title: item.title,
    date: item.date,
    url: item.url ?? item.id,
    lccn: firstString(item.number_lccn) ?? item.number_lccn,
    place: asArray(item.location).slice(0, 5),
    snippet: asArray(item.description).join(" ").slice(0, 500) || undefined,
    image_url: item.image_url,
  }));
  return { source: "Chronicling America (Library of Congress)", query, page, total: data.pagination?.of ?? results.length, results };
}

async function internetArchiveSearch(args, { fetchImpl }) {
  const query = requireString(args, "query");
  const mediatype = optionalEnum(args, "mediatype", ["texts","audio","movies","image","software","web","data","collection"], undefined);
  const limit = optionalInt(args, "limit", { min: 1, max: 100, fallback: 10 });
  const page = optionalInt(args, "page", { min: 1, max: 100000, fallback: 1 });
  const url = new URL("https://archive.org/advancedsearch.php");
  url.searchParams.set("q", mediatype ? `(${query}) AND mediatype:${mediatype}` : query);
  for (const field of ["identifier","title","creator","date","year","description","subject","collection","mediatype","downloads"]) {
    url.searchParams.append("fl[]", field);
  }
  if (typeof args?.sort === "string" && args.sort.trim() !== "") url.searchParams.append("sort[]", args.sort.trim());
  url.searchParams.set("rows", String(limit));
  url.searchParams.set("page", String(page));
  url.searchParams.set("output", "json");
  const data = await fetchJson(url.toString(), { fetchImpl, source: "Internet Archive" });
  const response = data.response ?? {};
  const results = asArray(response.docs).slice(0, limit).map((doc) => ({
    identifier: doc.identifier,
    title: doc.title,
    creator: asArray(doc.creator),
    date: doc.date,
    year: doc.year,
    mediatype: doc.mediatype,
    collection: asArray(doc.collection).slice(0, 5),
    subject: asArray(doc.subject).slice(0, 10),
    downloads: doc.downloads,
    description: typeof doc.description === "string" ? doc.description.slice(0, 500) : undefined,
    url: doc.identifier ? `https://archive.org/details/${doc.identifier}` : undefined,
  }));
  return { source: "Internet Archive", query, page, total: response.numFound ?? results.length, results };
}

async function hathitrustSearch(args, { fetchImpl }) {
  const idType = optionalEnum(args, "id_type", ["isbn","oclc","lccn","issn","htid","recordnumber"], undefined);
  if (!idType) throw new ToolError('"id_type" is required: one of isbn, oclc, lccn, issn, htid, recordnumber.');
  const identifier = requireString(args, "identifier").replace(/\s+/g, "");
  const url = `https://catalog.hathitrust.org/api/volumes/brief/${idType}/${encodeURIComponent(identifier)}.json`;
  const data = await fetchJson(url, { fetchImpl, source: "HathiTrust" });
  const records = Object.entries(data.records ?? {}).map(([recordId, record]) => ({
    record_id: recordId,
    title: record.titles?.[0] ?? firstString(record.title),
    publish_dates: asArray(record.publishDates),
    oclc: asArray(record.oclcs),
    isbn: asArray(record.isbns),
    issn: asArray(record.issns),
    lccn: asArray(record.lccns),
    url: record.recordURL ?? `https://catalog.hathitrust.org/Record/${recordId}`,
  }));
  const items = asArray(data.items).map((item) => ({
    item_id: item.itemID ?? item.htid,
    record_id: item.fromRecord,
    rights: item.rightsCode ?? item.rights,
    last_update: item.lastUpdate,
    url: item.itemURL ?? (item.itemID ? `https://babel.hathitrust.org/cgi/pt?id=${item.itemID}` : undefined),
  }));
  return { source: "HathiTrust Digital Library", id_type: idType, identifier, total: records.length, records, items };
}

const PRIVACY_NOTE =
  "Public figures and public records only. Do not use this to profile private " +
  "individuals or collect personal data about living people who are not public figures.";

async function wikipediaSearch(args, { fetchImpl }) {
  const query = requireString(args, "query");
  const language = (typeof args?.language === "string" && /^[a-z-]{2,12}$/i.test(args.language.trim())
    ? args.language.trim().toLowerCase() : "en");
  const limit = optionalInt(args, "limit", { min: 1, max: 100, fallback: 10 });
  const url = new URL(`https://${language}.wikipedia.org/w/rest.php/v1/search/page`);
  url.searchParams.set("q", query);
  url.searchParams.set("limit", String(limit));
  const data = await fetchJson(url.toString(), {
    fetchImpl,
    headers: { "User-Agent": "public-records-mcp/0.1.0 (open-source research tool; https://github.com/hunnerchristian4-rgb/public-records-mcp)" },
    source: "Wikipedia",
  });
  const results = asArray(data.pages).slice(0, limit).map((page) => ({
    id: page.id,
    title: page.title,
    description: page.description,
    excerpt: typeof page.excerpt === "string" ? page.excerpt.replace(/<[^>]+>/g, "") : undefined,
    url: page.key ? `https://${language}.wikipedia.org/wiki/${encodeURIComponent(page.key.replace(/ /g, "_"))}` : undefined,
  }));
  return { source: "Wikipedia", query, language, total: results.length, results, privacy_note: PRIVACY_NOTE };
}

async function fecSearch(args, { fetchImpl, env }) {
  const query = requireString(args, "query");
  const resource = optionalEnum(args, "resource", ["candidates", "committees"], "candidates");
  const limit = optionalInt(args, "limit", { min: 1, max: 100, fallback: 10 });
  const page = optionalInt(args, "page", { min: 1, max: 100000, fallback: 1 });
  const apiKey = requireKey(env, "FEC_API_KEY", "https://api.data.gov/signup/");
  const url = new URL(`https://api.open.fec.gov/v1/${resource}/search/`);
  url.searchParams.set("q", query);
  url.searchParams.set("per_page", String(limit));
  url.searchParams.set("page", String(page));
  url.searchParams.set("api_key", apiKey);
  const data = await fetchJson(url.toString(), { fetchImpl, source: "FEC (OpenFEC)" });
  const results = asArray(data.results).slice(0, limit).map((item) =>
    resource === "candidates"
      ? {
          candidate_id: item.candidate_id,
          title: item.name,
          name: item.name,
          office: item.office_full ?? item.office,
          state: item.state,
          party: item.party_full ?? item.party,
          election_years: asArray(item.election_years),
          url: item.candidate_id ? `https://www.fec.gov/data/candidate/${item.candidate_id}/` : undefined,
        }
      : {
          committee_id: item.committee_id,
          title: item.name,
          name: item.name,
          committee_type: item.committee_type_full ?? item.committee_type,
          state: item.state,
          party: item.party_full ?? item.party,
          url: item.committee_id ? `https://www.fec.gov/data/committee/${item.committee_id}/` : undefined,
        });
  return { source: "Federal Election Commission (OpenFEC)", query, resource, page, total: data.pagination?.count ?? results.length, results, privacy_note: PRIVACY_NOTE };
}

async function secEdgarSearch(args, { fetchImpl, env }) {
  const query = requireString(args, "query");
  const limit = optionalInt(args, "limit", { min: 1, max: 100, fallback: 10 });
  const offset = optionalInt(args, "offset", { min: 0, max: 10000, fallback: 0 });
  const url = new URL("https://efts.sec.gov/LATEST/search-index");
  url.searchParams.set("q", query);
  if (typeof args?.forms === "string" && args.forms.trim() !== "") url.searchParams.set("forms", args.forms.trim());
  for (const [field, param] of [["start_date", "startdt"], ["end_date", "enddt"]]) {
    const value = args?.[field];
    if (value === undefined || value === null) continue;
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new ToolError(`"${field}" must be a date in YYYY-MM-DD format.`);
    }
    url.searchParams.set(param, value);
  }
  if (offset) url.searchParams.set("from", String(offset));
  const userAgent = (typeof env?.SEC_EDGAR_USER_AGENT === "string" && env.SEC_EDGAR_USER_AGENT.trim() !== "")
    ? env.SEC_EDGAR_USER_AGENT.trim()
    : "public-records-mcp (open-source research tool) contact via github.com/hunnerchristian4-rgb/public-records-mcp";
  const data = await fetchJson(url.toString(), {
    fetchImpl,
    headers: { "User-Agent": userAgent },
    source: "SEC EDGAR",
  });
  const hits = data.hits ?? {};
  const results = asArray(hits.hits).slice(0, limit).map((hit) => {
    const src = hit._source ?? {};
    const adsh = src.adsh;
    const cik = firstString(src.ciks)?.replace(/^0+/, "");
    const filename = typeof hit._id === "string" && hit._id.includes(":") ? hit._id.split(":").slice(1).join(":") : undefined;
    return {
      accession_number: adsh,
      title: firstString(src.display_names) ?? src.entity_name,
      filer: firstString(src.display_names),
      ciks: asArray(src.ciks),
      form: src.form ?? src.root_form,
      date: src.file_date,
      period_ending: src.period_ending,
      url: cik && adsh
        ? `https://www.sec.gov/Archives/edgar/data/${cik}/${adsh.replace(/-/g, "")}/${filename ?? `${adsh}-index.htm`}`
        : undefined,
    };
  });
  return { source: "SEC EDGAR full-text search", query, offset, total: hits.total?.value ?? hits.total ?? results.length, results, privacy_note: PRIVACY_NOTE };
}

async function federalRegisterSearch(args, { fetchImpl }) {
  const query = requireString(args, "query");
  const limit = optionalInt(args, "limit", { min: 1, max: 100, fallback: 10 });
  const page = optionalInt(args, "page", { min: 1, max: 100000, fallback: 1 });
  const url = new URL("https://www.federalregister.gov/api/v1/documents.json");
  url.searchParams.set("conditions[term]", query);
  url.searchParams.set("per_page", String(limit));
  url.searchParams.set("page", String(page));
  url.searchParams.set("order", "relevance");
  for (const [field, param] of [["start_date", "conditions[publication_date][gte]"], ["end_date", "conditions[publication_date][lte]"]]) {
    const value = args?.[field];
    if (value === undefined || value === null) continue;
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new ToolError(`"${field}" must be a date in YYYY-MM-DD format.`);
    }
    url.searchParams.set(param, value);
  }
  const data = await fetchJson(url.toString(), { fetchImpl, source: "Federal Register" });
  const results = asArray(data.results).slice(0, limit).map((doc) => ({
    document_number: doc.document_number,
    title: doc.title,
    type: doc.type,
    date: doc.publication_date,
    agencies: asArray(doc.agencies).map((a) => a.name).filter(Boolean),
    abstract: typeof doc.abstract === "string" ? doc.abstract.slice(0, 500) : undefined,
    url: doc.html_url,
  }));
  return { source: "Federal Register", query, page, total: data.count ?? results.length, results, privacy_note: PRIVACY_NOTE };
}

const PROPERTY_LINKS = {
  NY: [
    { county: "New York City (Manhattan, Brooklyn, Queens, Bronx)", title: "NYC ACRIS — recorded deeds/mortgages/liens (City Register)", url: "https://a836-acris.nyc.gov/DS/DocumentSearch/Index", how: "Search by party name, address, or borough-block-lot (BBL). Staten Island/Richmond County is NOT in ACRIS — use the Richmond County Clerk." },
    { county: "New York City", title: "NYC Department of Finance — property tax / assessment lookup", url: "https://propertyinquiry.finance.nyc.gov/", how: "Search by address or BBL for assessed value, tax class, exemptions." },
    { county: "New York City", title: "NYC Open Data — ACRIS document index datasets", url: "https://opendata.cityofnewyork.us/", how: "Search 'ACRIS' for the free bulk index datasets (same data as ACRIS, API-friendly)." },
    { county: "Westchester", title: "Westchester County Clerk — land records", url: "https://www.westchesterclerk.com/", how: "Use the land-records / e-search portal; search by name or parcel." },
    { county: "Nassau", title: "Nassau County Clerk — land records", url: "https://www.nassaucountyny.gov/1511/County-Clerk", how: "Follow links to recorded-document search; search by name or section/block/lot." },
    { county: "Suffolk", title: "Suffolk County Clerk — land records", url: "https://www.suffolkcountyny.gov/Elected-Officials/County-Clerk", how: "Follow links to the records search; search by name or parcel." },
    { county: "Erie (Buffalo)", title: "Erie County Clerk — recorded documents", url: "https://www.erie.gov/clerk/", how: "Use the online records search; search by name or parcel." },
    { county: "Statewide guidance", title: "New York State — county clerks directory (recorded deeds are county-level)", url: "https://www.ny.gov/", how: "NY has no statewide deed index. Identify the county, then use that county clerk's search. For LLC owners, chain to business_registry_links (NY DOS)." },
  ],
  FL: [
    { county: "Miami-Dade", title: "Miami-Dade Property Appraiser — parcel/owner search", url: "https://www.miamidade.gov/Apps/PA/PropertySearch/", how: "Search by owner name, address, or folio number; sales history included." },
    { county: "Miami-Dade", title: "Miami-Dade Clerk — official records (deeds/liens)", url: "https://onlineservices.miami-dadeclerk.com/officialrecords/", how: "Search recorded documents by party name." },
    { county: "Broward", title: "Broward County Property Appraiser — parcel search", url: "https://web.bcpa.net/BcpaClient/", how: "Search by owner name, address, or folio." },
    { county: "Palm Beach", title: "Palm Beach County Property Appraiser (PAPA)", url: "https://pbcpao.gov/", how: "Search by owner name, address, or parcel control number." },
    { county: "Orange (Orlando)", title: "Orange County Property Appraiser — parcel search", url: "https://ocpaweb.ocpafl.org/parcelsearch", how: "Search by owner name, address, or parcel ID." },
    { county: "Hillsborough (Tampa)", title: "Hillsborough County Property Appraiser — property search", url: "https://gis.hcpafl.org/propertysearch/", how: "Search by owner name, address, or folio." },
    { county: "Duval (Jacksonville)", title: "Duval County Property Appraiser", url: "https://paopropertysearch.coj.net/", how: "Search by owner name, address, or parcel (RE) number." },
    { county: "Statewide guidance", title: "Florida Dept. of Revenue — county property appraisers directory", url: "https://floridarevenue.com/property/Pages/LocalOfficials.aspx", how: "FL has no statewide parcel index; each county property appraiser + clerk of court holds the records. For LLC owners, chain to business_registry_links (Sunbiz)." },
  ],
};

function propertyRecordsLinks(args) {
  const state = optionalEnum(args, "state", ["NY", "FL"], undefined);
  if (!state) throw new ToolError('"state" is required: "NY" or "FL".');
  const county = typeof args?.county === "string" ? args.county.trim().toLowerCase() : "";
  const query = typeof args?.query === "string" ? args.query.trim() : undefined;
  let links = PROPERTY_LINKS[state];
  if (county) {
    const narrowed = links.filter((l) => l.county.toLowerCase().includes(county));
    if (narrowed.length) links = narrowed;
  }
  const results = links.map((l) => ({ title: `${l.title} (${l.county})`, county: l.county, url: l.url, how: l.how }));
  return {
    source: `Official ${state} county property-record searches (link-out)`,
    state,
    ...(query ? { query, query_note: "Search this name/address manually at the links below; this tool sends it nowhere." } : {}),
    note: "No free property-records API exists: deeds and assessments are held county by county. These are the official government searches — open one and search there. Public records / public figures only.",
    total: results.length,
    results,
    privacy_note: PRIVACY_NOTE,
  };
}

const REGISTRY_LINKS = {
  NY: [
    { title: "NY Department of State — Corporation & Business Entity Search", url: "https://apps.dos.ny.gov/publicInquiry/", how: "Search by entity name. Shows DOS ID, entity type, county, filing date, status, and process address. Free, no account." },
    { title: "NY DOS — business entity guidance / records requests", url: "https://dos.ny.gov/corporations-business-entities", how: "For certified copies or documents not shown online, request records from DOS." },
  ],
  DE: [
    { title: "Delaware Division of Corporations — Entity Search", url: "https://icis.corp.delaware.gov/ecorp/entitysearch/namesearch.aspx", how: "Search by entity name or file number. Shows entity type, status, formation date, registered agent. Officer/director names are generally NOT in the free search (annual-report images require a paid request; LLCs don't file them)." },
    { title: "Delaware Division of Corporations — home / document requests", url: "https://corp.delaware.gov/", how: "Order certified copies, good-standing certificates, or filed documents here (fees apply)." },
  ],
  FL: [
    { title: "Florida Sunbiz — Division of Corporations entity search", url: "https://search.sunbiz.org/Inquiry/CorporationSearch/ByName", how: "Search by entity name; shows officers/managers, registered agent, annual reports, and document images. Free." },
  ],
};

function businessRegistryLinks(args) {
  const state = optionalEnum(args, "state", ["NY", "DE", "FL"], undefined);
  if (!state) throw new ToolError('"state" is required: "NY", "DE", or "FL".');
  const query = typeof args?.query === "string" ? args.query.trim() : undefined;
  const results = REGISTRY_LINKS[state].map((l) => ({ title: l.title, url: l.url, how: l.how }));
  return {
    source: `Official ${state} business-entity registry (link-out)`,
    state,
    ...(query ? { query, query_note: "Search this entity name manually at the links below; this tool sends it nowhere." } : {}),
    note: "State business registries offer no free public search API, so this tool returns the official search pages rather than fetching records. Public records / public figures only.",
    total: results.length,
    results,
    privacy_note: PRIVACY_NOTE,
  };
}


const HANDLERS = {
  loc_search: locSearch,
  dpla_search: dplaSearch,
  courtlistener_search: courtlistenerSearch,
  census_data: censusData,
  fred_series: fredSeries,
  nara_search: naraSearch,
  smithsonian_search: smithsonianSearch,
  europeana_search: europeanaSearch,
  congress_search: congressSearch,
  chronicling_america_search: chroniclingAmericaSearch,
  internet_archive_search: internetArchiveSearch,
  hathitrust_search: hathitrustSearch,
  wikipedia_search: wikipediaSearch,
  fec_search: fecSearch,
  sec_edgar_search: secEdgarSearch,
  federal_register_search: federalRegisterSearch,
  property_records_links: propertyRecordsLinks,
  business_registry_links: businessRegistryLinks,
};

export const TOOL_NAMES = Object.keys(HANDLERS);

/**
 * Invoke a tool by name.
 *
 * @param {string} name
 * @param {object} [args]
 * @param {{fetchImpl?: typeof fetch, env?: Record<string,string|undefined>}} [deps]
 * @returns {Promise<object>} JSON-serializable result
 * @throws {ToolError} on validation, missing-key, or upstream API errors
 */
export async function callTool(name, args = {}, deps = {}) {
  const handler = HANDLERS[name];
  if (!handler) {
    throw new ToolError(
      `Unknown tool "${name}". Available tools: ${TOOL_NAMES.join(", ")}.`,
    );
  }
  const fetchImpl = deps.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== "function") {
    throw new ToolError("No fetch implementation available; Node.js 18+ is required.");
  }
  return handler(args ?? {}, { fetchImpl, env: deps.env ?? process.env });
}
