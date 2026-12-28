import { test } from "node:test";
import assert from "node:assert/strict";
import { TOOL_DEFINITIONS, ToolError, callTool, redactUrl } from "../src/tools.js";

/** Build a mock fetch that records calls and returns a canned JSON body. */
function mockFetch(body, { ok = true, status = 200 } = {}) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), options });
    return {
      ok,
      status,
      json: async () => body,
      text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
    };
  };
  return { fetchImpl, calls };
}

test("advertises exactly eighteen tools with JSON schemas", () => {
  assert.deepEqual(
    TOOL_DEFINITIONS.map((t) => t.name),
    ["loc_search", "dpla_search", "courtlistener_search", "census_data", "fred_series", "nara_search", "smithsonian_search", "europeana_search", "congress_search", "chronicling_america_search", "internet_archive_search", "hathitrust_search", "wikipedia_search", "fec_search", "sec_edgar_search", "federal_register_search", "property_records_links", "business_registry_links"],
  );
  for (const tool of TOOL_DEFINITIONS) {
    assert.equal(tool.inputSchema.type, "object");
    assert.ok(tool.description.length > 20);
    assert.ok(Array.isArray(tool.inputSchema.required));
    // All handlers are read-only; link builders never fetch (closed world),
    // search tools query external public APIs (open world).
    assert.deepEqual(tool.annotations, {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: !tool.name.endsWith("_links"),
    });
  }
});

test("loc_search queries LOC without a key and normalizes results", async () => {
  const { fetchImpl, calls } = mockFetch({
    pagination: { of: 42 },
    results: [
      {
        id: "https://www.loc.gov/item/123/",
        title: "Chester County map",
        date: "1870",
        url: "https://www.loc.gov/item/123/",
        description: ["A map."],
        subject: ["South Carolina"],
        contributor: ["Someone"],
        original_format: ["map"],
      },
    ],
  });
  const out = await callTool(
    "loc_search",
    { query: "Chester County", format: "maps", limit: 5 },
    { fetchImpl, env: {} },
  );
  const url = new URL(calls[0].url);
  assert.equal(url.hostname, "www.loc.gov");
  assert.equal(url.pathname, "/maps/");
  assert.equal(url.searchParams.get("q"), "Chester County");
  assert.equal(url.searchParams.get("fo"), "json");
  assert.equal(url.searchParams.get("c"), "5");
  assert.equal(out.total, 42);
  assert.equal(out.results[0].title, "Chester County map");
  assert.deepEqual(out.results[0].subjects, ["South Carolina"]);
});

test("dpla_search sends the API key and normalizes docs", async () => {
  const { fetchImpl, calls } = mockFetch({
    count: 1,
    docs: [
      {
        id: "abc",
        isShownAt: "https://example.org/item",
        dataProvider: "State Library",
        provider: { name: "DPLA Partner" },
        sourceResource: {
          title: ["Labor contract"],
          creator: ["Freedmen's Bureau"],
          date: { displayDate: "1868" },
          description: ["Contract text"],
        },
      },
    ],
  });
  const out = await callTool(
    "dpla_search",
    { query: "labor contract" },
    { fetchImpl, env: { DPLA_API_KEY: "test-dpla-key" } },
  );
  assert.equal(new URL(calls[0].url).searchParams.get("api_key"), "test-dpla-key");
  assert.equal(out.results[0].title, "Labor contract");
  assert.equal(out.results[0].date, "1868");
  assert.equal(out.results[0].provider, "DPLA Partner");
});

test("dpla_search without a key fails gracefully and names the env var", async () => {
  const { fetchImpl, calls } = mockFetch({});
  await assert.rejects(
    callTool("dpla_search", { query: "x" }, { fetchImpl, env: {} }),
    (err) => err instanceof ToolError && /DPLA_API_KEY/.test(err.message),
  );
  assert.equal(calls.length, 0, "must not call the API without a key");
});

test("courtlistener_search sends the token header when configured", async () => {
  const { fetchImpl, calls } = mockFetch({
    count: 1,
    results: [
      {
        id: 7,
        caseName: "Brown v. Board of Education",
        court: "Supreme Court of the United States",
        dateFiled: "1954-05-17",
        citation: ["347 U.S. 483"],
        snippet: "separate <em>educational</em> facilities",
        absolute_url: "/opinion/7/brown/",
      },
    ],
  });
  const out = await callTool(
    "courtlistener_search",
    { query: "Brown v Board" },
    { fetchImpl, env: { COURTLISTENER_TOKEN: "secret-token" } },
  );
  assert.equal(calls[0].options.headers.Authorization, "Token secret-token");
  assert.equal(out.authenticated, true);
  assert.equal(out.results[0].case_name, "Brown v. Board of Education");
  assert.equal(out.results[0].snippet, "separate educational facilities");
  assert.equal(out.results[0].url, "https://www.courtlistener.com/opinion/7/brown/");
});

test("courtlistener_search works without a token (no auth header)", async () => {
  const { fetchImpl, calls } = mockFetch({ count: 0, results: [] });
  const out = await callTool(
    "courtlistener_search",
    { query: "anything", type: "d" },
    { fetchImpl, env: {} },
  );
  assert.equal(calls[0].options.headers.Authorization, undefined);
  assert.equal(new URL(calls[0].url).searchParams.get("type"), "d");
  assert.equal(out.authenticated, false);
});

test("census_data converts the header-row array into records", async () => {
  const { fetchImpl, calls } = mockFetch([
    ["NAME", "B01003_001E", "state"],
    ["Pennsylvania", "13002700", "42"],
    ["Ohio", "11780017", "39"],
  ]);
  const out = await callTool(
    "census_data",
    {
      year: 2023,
      variables: ["NAME", "B01003_001E"],
      for_geography: "state:*",
    },
    { fetchImpl, env: { CENSUS_API_KEY: "census-key" } },
  );
  const url = new URL(calls[0].url);
  assert.equal(url.pathname, "/data/2023/acs/acs5");
  assert.equal(url.searchParams.get("get"), "NAME,B01003_001E");
  assert.equal(url.searchParams.get("for"), "state:*");
  assert.equal(url.searchParams.get("key"), "census-key");
  assert.deepEqual(out.records[0], {
    NAME: "Pennsylvania",
    B01003_001E: "13002700",
    state: "42",
  });
});

test("census_data rejects malformed arguments", async () => {
  const { fetchImpl } = mockFetch([]);
  await assert.rejects(
    callTool("census_data", { year: 2023, variables: [], for_geography: "state:*" }, { fetchImpl, env: {} }),
    /variables/,
  );
  await assert.rejects(
    callTool(
      "census_data",
      { year: 2023, dataset: "../etc", variables: ["NAME"], for_geography: "state:*" },
      { fetchImpl, env: {} },
    ),
    /dataset/,
  );
});

test("fred_series parses observations, including missing values", async () => {
  const { fetchImpl, calls } = mockFetch({
    count: 3,
    units: "Percent",
    observation_start: "2024-01-01",
    observation_end: "2024-03-01",
    observations: [
      { date: "2024-01-01", value: "3.7" },
      { date: "2024-02-01", value: "." },
      { date: "2024-03-01", value: "3.9" },
    ],
  });
  const out = await callTool(
    "fred_series",
    { series_id: "unrate", observation_start: "2024-01-01" },
    { fetchImpl, env: { FRED_API_KEY: "fred-key" } },
  );
  const url = new URL(calls[0].url);
  assert.equal(url.searchParams.get("series_id"), "UNRATE");
  assert.equal(url.searchParams.get("api_key"), "fred-key");
  assert.deepEqual(out.observations, [
    { date: "2024-01-01", value: 3.7 },
    { date: "2024-02-01", value: null },
    { date: "2024-03-01", value: 3.9 },
  ]);
});

test("fred_series without a key fails gracefully and names the env var", async () => {
  const { fetchImpl, calls } = mockFetch({});
  await assert.rejects(
    callTool("fred_series", { series_id: "UNRATE" }, { fetchImpl, env: {} }),
    (err) => err instanceof ToolError && /FRED_API_KEY/.test(err.message),
  );
  assert.equal(calls.length, 0);
});

test("upstream HTTP errors surface status but never leak the API key", async () => {
  const { fetchImpl } = mockFetch("invalid key", { ok: false, status: 403 });
  await assert.rejects(
    callTool(
      "fred_series",
      { series_id: "UNRATE" },
      { fetchImpl, env: { FRED_API_KEY: "super-secret" } },
    ),
    (err) => {
      assert.match(err.message, /HTTP 403/);
      assert.doesNotMatch(err.message, /super-secret/);
      return true;
    },
  );
});

test("validation errors are ToolErrors with actionable messages", async () => {
  const { fetchImpl } = mockFetch({});
  await assert.rejects(callTool("loc_search", {}, { fetchImpl, env: {} }), /"query" is required/);
  await assert.rejects(
    callTool("loc_search", { query: "x", limit: 500 }, { fetchImpl, env: {} }),
    /"limit" must be an integer between 1 and 100/,
  );
  await assert.rejects(
    callTool("fred_series", { series_id: "UNRATE", observation_start: "Jan 2024" }, {
      fetchImpl,
      env: { FRED_API_KEY: "k" },
    }),
    /YYYY-MM-DD/,
  );
  await assert.rejects(callTool("nope", {}, { fetchImpl, env: {} }), /Unknown tool/);
});

test("redactUrl strips credential parameters", () => {
  assert.equal(
    redactUrl("https://api.example.org/x?api_key=abc&key=def&wskey=ghi&q=hi"),
    "https://api.example.org/x?api_key=REDACTED&key=REDACTED&wskey=REDACTED&q=hi",
  );
});

test("nara_search sends x-api-key header and normalizes hits", async () => {
  const { fetchImpl, calls } = mockFetch({
    body: {
      hits: {
        total: { value: 7 },
        hits: [
          { _source: { record: { naId: 12345, title: "Labor contract", levelOfDescription: "fileUnit", recordGroupNumber: 105 } } },
        ],
      },
    },
  });
  const out = await callTool(
    "nara_search",
    { query: "Freedmen's Bureau Chester", limit: 5 },
    { fetchImpl, env: { NARA_API_KEY: "test-nara-key" } },
  );
  const url = new URL(calls[0].url);
  assert.equal(url.origin + url.pathname, "https://catalog.archives.gov/api/v2/records/search");
  assert.equal(url.searchParams.get("q"), "Freedmen's Bureau Chester");
  assert.equal(url.searchParams.get("limit"), "5");
  assert.equal(calls[0].options.headers["x-api-key"], "test-nara-key");
  assert.doesNotMatch(calls[0].url, /test-nara-key/);
  assert.equal(out.total, 7);
  assert.equal(out.results[0].title, "Labor contract");
  assert.equal(out.results[0].url, "https://catalog.archives.gov/id/12345");
});

test("nara_search without a key fails gracefully and names the env var", async () => {
  const { fetchImpl, calls } = mockFetch({});
  await assert.rejects(
    callTool("nara_search", { query: "x" }, { fetchImpl, env: {} }),
    (err) => err instanceof ToolError && /NARA_API_KEY/.test(err.message),
  );
  assert.equal(calls.length, 0, "must not call the API without a key");
});

test("smithsonian_search sends api_key and normalizes rows", async () => {
  const { fetchImpl, calls } = mockFetch({
    response: {
      rowCount: 3,
      rows: [
        {
          id: "edanmdm-abc",
          title: "Frederick Douglass",
          unitCode: "NMAAHC",
          content: {
            descriptiveNonRepeating: {
              record_ID: "edanmdm-abc",
              unit_code: "NMAAHC",
              record_link: "https://www.si.edu/object/abc",
              online_media: { media: [{ thumbnail: "https://example.org/t.jpg", content: "https://example.org/full.jpg" }] },
            },
            indexedStructured: { date: ["1870s"] },
          },
        },
      ],
    },
  });
  const out = await callTool(
    "smithsonian_search",
    { query: "Frederick Douglass", limit: 5, start: 10 },
    { fetchImpl, env: { SMITHSONIAN_API_KEY: "test-si-key" } },
  );
  const url = new URL(calls[0].url);
  assert.equal(url.origin + url.pathname, "https://api.si.edu/openaccess/api/v1.0/search");
  assert.equal(url.searchParams.get("q"), "Frederick Douglass");
  assert.equal(url.searchParams.get("rows"), "5");
  assert.equal(url.searchParams.get("start"), "10");
  assert.equal(url.searchParams.get("api_key"), "test-si-key");
  assert.equal(out.total, 3);
  assert.equal(out.results[0].title, "Frederick Douglass");
  assert.equal(out.results[0].unit_code, "NMAAHC");
  assert.equal(out.results[0].thumbnail, "https://example.org/t.jpg");
});

test("smithsonian_search without a key fails gracefully and names the env var", async () => {
  const { fetchImpl, calls } = mockFetch({});
  await assert.rejects(
    callTool("smithsonian_search", { query: "x" }, { fetchImpl, env: {} }),
    (err) => err instanceof ToolError && /SMITHSONIAN_API_KEY/.test(err.message),
  );
  assert.equal(calls.length, 0, "must not call the API without a key");
});

test("europeana_search sends wskey and normalizes items", async () => {
  const { fetchImpl, calls } = mockFetch({
    totalResults: 42,
    items: [
      {
        id: "/90402/SK-A-2344",
        title: ["The Milkmaid"],
        dcCreator: ["Johannes Vermeer"],
        year: ["c. 1660"],
        dataProvider: ["Rijksmuseum"],
        country: ["Netherlands"],
        rights: ["http://creativecommons.org/publicdomain/mark/1.0/"],
        guid: "https://www.europeana.eu/item/90402/SK_A_2344",
        edmPreview: ["https://example.org/preview.jpg"],
      },
    ],
  });
  const out = await callTool(
    "europeana_search",
    { query: "Vermeer Milkmaid", limit: 5 },
    { fetchImpl, env: { EUROPEANA_API_KEY: "test-eu-key" } },
  );
  const url = new URL(calls[0].url);
  assert.equal(url.origin + url.pathname, "https://api.europeana.eu/record/v2/search.json");
  assert.equal(url.searchParams.get("query"), "Vermeer Milkmaid");
  assert.equal(url.searchParams.get("rows"), "5");
  assert.equal(url.searchParams.get("start"), "1");
  assert.equal(url.searchParams.get("wskey"), "test-eu-key");
  assert.equal(out.total, 42);
  assert.equal(out.results[0].title, "The Milkmaid");
  assert.deepEqual(out.results[0].creator, ["Johannes Vermeer"]);
  assert.equal(out.results[0].thumbnail, "https://example.org/preview.jpg");
});

test("europeana_search without a key fails gracefully and names the env var", async () => {
  const { fetchImpl, calls } = mockFetch({});
  await assert.rejects(
    callTool("europeana_search", { query: "x" }, { fetchImpl, env: {} }),
    (err) => err instanceof ToolError && /EUROPEANA_API_KEY/.test(err.message),
  );
  assert.equal(calls.length, 0, "must not call the API without a key");
});

test("congress_search lists bills by congress/type and filters page by query", async () => {
  const { fetchImpl, calls } = mockFetch({
    pagination: { count: 100 },
    bills: [
      { congress: 119, type: "HR", number: "1", title: "Voting Rights Act", latestAction: { text: "Referred", actionDate: "2025-01-03" }, updateDate: "2025-01-04", url: "https://api.congress.gov/v3/bill/119/hr/1" },
      { congress: 119, type: "HR", number: "2", title: "Farm Bill", latestAction: { text: "Referred", actionDate: "2025-01-03" }, updateDate: "2025-01-04", url: "https://api.congress.gov/v3/bill/119/hr/2" },
    ],
  });
  const out = await callTool(
    "congress_search",
    { resource: "bills", congress: 119, bill_type: "hr", query: "voting", limit: 10 },
    { fetchImpl, env: { CONGRESS_API_KEY: "test-congress-key" } },
  );
  const url = new URL(calls[0].url);
  assert.equal(url.origin + url.pathname, "https://api.congress.gov/v3/bill/119/hr");
  assert.equal(url.searchParams.get("format"), "json");
  assert.equal(url.searchParams.get("limit"), "10");
  assert.equal(url.searchParams.get("api_key"), "test-congress-key");
  assert.equal(out.total, 100);
  assert.equal(out.results.length, 1);
  assert.equal(out.results[0].title, "Voting Rights Act");
});

test("congress_search lists members and validates bill_type", async () => {
  const { fetchImpl, calls } = mockFetch({
    pagination: { count: 535 },
    members: [
      { bioguideId: "X000001", name: "Example, Jane", partyName: "Independent", state: "Pennsylvania", district: 3, updateDate: "2025-01-01", url: "https://api.congress.gov/v3/member/X000001" },
    ],
  });
  const out = await callTool(
    "congress_search",
    { resource: "members", congress: 119 },
    { fetchImpl, env: { CONGRESS_API_KEY: "test-congress-key" } },
  );
  assert.equal(new URL(calls[0].url).pathname, "/v3/member/congress/119");
  assert.equal(out.results[0].bioguide_id, "X000001");
  await assert.rejects(
    callTool("congress_search", { bill_type: "hr" }, { fetchImpl, env: { CONGRESS_API_KEY: "k" } }),
    /bill_type.*requires "congress"/,
  );
});

test("congress_search without a key fails gracefully and names the env var", async () => {
  const { fetchImpl, calls } = mockFetch({});
  await assert.rejects(
    callTool("congress_search", {}, { fetchImpl, env: {} }),
    (err) => err instanceof ToolError && /CONGRESS_API_KEY/.test(err.message),
  );
  assert.equal(calls.length, 0, "must not call the API without a key");
});

test("chronicling_america_search queries loc.gov collection without a key", async () => {
  const { fetchImpl, calls } = mockFetch({ pagination: { of: 12 }, results: [{ id: "https://www.loc.gov/resource/sn1/1870-01-01/ed-1/?sp=1", title: "The Chester Reporter", date: "1870-01-01", url: "https://www.loc.gov/resource/sn1/", number_lccn: ["sn1"], location: ["chester", "south carolina"], description: ["OCR text here"] }] });
  const out = await callTool("chronicling_america_search", { query: "John Smith", start_date: "1865-01-01", end_date: "1870-12-31", limit: 5 }, { fetchImpl, env: {} });
  const url = new URL(calls[0].url);
  assert.equal(url.pathname, "/collections/chronicling-america/");
  assert.equal(url.searchParams.get("fo"), "json");
  assert.equal(url.searchParams.get("start_date"), "1865-01-01");
  assert.equal(out.total, 12);
  assert.equal(out.results[0].lccn, "sn1");
  assert.equal(out.results[0].snippet, "OCR text here");
});

test("internet_archive_search queries advancedsearch without a key", async () => {
  const { fetchImpl, calls } = mockFetch({ response: { numFound: 3, docs: [{ identifier: "chesterhistory", title: "History of Chester County", creator: ["Doe, Jane"], year: 1900, mediatype: "texts", collection: ["americana"], downloads: 42 }] } });
  const out = await callTool("internet_archive_search", { query: "Chester County history", mediatype: "texts", sort: "downloads desc" }, { fetchImpl, env: {} });
  const url = new URL(calls[0].url);
  assert.equal(url.origin + url.pathname, "https://archive.org/advancedsearch.php");
  assert.match(url.searchParams.get("q"), /mediatype:texts/);
  assert.equal(url.searchParams.get("output"), "json");
  assert.ok(url.searchParams.getAll("fl[]").includes("identifier"));
  assert.equal(out.total, 3);
  assert.equal(out.results[0].url, "https://archive.org/details/chesterhistory");
});

test("hathitrust_search looks up by identifier without a key", async () => {
  const { fetchImpl, calls } = mockFetch({ records: { "000578050": { titles: ["Example Title"], publishDates: ["1901"], oclcs: ["424023"], recordURL: "https://catalog.hathitrust.org/Record/000578050" } }, items: [{ itemID: "mdp.39015058510069", fromRecord: "000578050", rightsCode: "pd", itemURL: "https://babel.hathitrust.org/cgi/pt?id=mdp.39015058510069" }] });
  const out = await callTool("hathitrust_search", { id_type: "oclc", identifier: "424023" }, { fetchImpl, env: {} });
  assert.equal(calls[0].url, "https://catalog.hathitrust.org/api/volumes/brief/oclc/424023.json");
  assert.equal(out.records[0].title, "Example Title");
  assert.equal(out.items[0].rights, "pd");
  await assert.rejects(callTool("hathitrust_search", { identifier: "x" }, { fetchImpl, env: {} }), /id_type/);
});

test("wikipedia_search queries REST search without a key", async () => {
  const { fetchImpl, calls } = mockFetch({ pages: [{ id: 1, key: "Frederick_Douglass", title: "Frederick Douglass", description: "American abolitionist", excerpt: "<span>Frederick</span> Douglass" }] });
  const out = await callTool("wikipedia_search", { query: "Frederick Douglass", limit: 5 }, { fetchImpl, env: {} });
  const url = new URL(calls[0].url);
  assert.equal(url.hostname, "en.wikipedia.org");
  assert.equal(url.pathname, "/w/rest.php/v1/search/page");
  assert.equal(out.results[0].url, "https://en.wikipedia.org/wiki/Frederick_Douglass");
  assert.equal(out.results[0].excerpt, "Frederick Douglass");
  assert.match(out.privacy_note, /Public figures/);
});

test("fec_search requires FEC_API_KEY and normalizes candidates", async () => {
  const noKey = mockFetch({});
  await assert.rejects(callTool("fec_search", { query: "Smith" }, { fetchImpl: noKey.fetchImpl, env: {} }), /FEC_API_KEY/);
  assert.equal(noKey.calls.length, 0);
  const { fetchImpl, calls } = mockFetch({ pagination: { count: 7 }, results: [{ candidate_id: "H0XX00000", name: "SMITH, JANE", office_full: "House", state: "NY", party_full: "Democratic Party", election_years: [2026] }] });
  const out = await callTool("fec_search", { query: "Jane Smith" }, { fetchImpl, env: { FEC_API_KEY: "test-key" } });
  const url = new URL(calls[0].url);
  assert.equal(url.origin + url.pathname, "https://api.open.fec.gov/v1/candidates/search/");
  assert.equal(out.total, 7);
  assert.equal(out.results[0].url, "https://www.fec.gov/data/candidate/H0XX00000/");
});

test("sec_edgar_search sends declared User-Agent and builds filing URLs", async () => {
  const { fetchImpl, calls } = mockFetch({ hits: { total: { value: 3 }, hits: [{ _id: "0000320193-26-000001:aapl-10k.htm", _source: { adsh: "0000320193-26-000001", ciks: ["0000320193"], display_names: ["Apple Inc. (AAPL)"], form: "10-K", file_date: "2026-11-01" } }] } });
  const out = await callTool("sec_edgar_search", { query: '"climate risk"', forms: "10-K" }, { fetchImpl, env: { SEC_EDGAR_USER_AGENT: "Example Research admin@example.com" } });
  const url = new URL(calls[0].url);
  assert.equal(url.origin + url.pathname, "https://efts.sec.gov/LATEST/search-index");
  assert.equal(url.searchParams.get("forms"), "10-K");
  assert.equal(calls[0].options.headers["User-Agent"], "Example Research admin@example.com");
  assert.equal(out.total, 3);
  assert.equal(out.results[0].url, "https://www.sec.gov/Archives/edgar/data/320193/000032019326000001/aapl-10k.htm");
});

test("federal_register_search queries documents.json without a key", async () => {
  const { fetchImpl, calls } = mockFetch({ count: 12, results: [{ document_number: "2026-00001", title: "Example Rule", type: "Rule", publication_date: "2026-12-01", agencies: [{ name: "Example Agency" }], html_url: "https://www.federalregister.gov/documents/2026-00001" }] });
  const out = await callTool("federal_register_search", { query: "example", start_date: "2026-01-01" }, { fetchImpl, env: {} });
  const url = new URL(calls[0].url);
  assert.equal(url.origin + url.pathname, "https://www.federalregister.gov/api/v1/documents.json");
  assert.equal(url.searchParams.get("conditions[term]"), "example");
  assert.equal(out.total, 12);
  assert.deepEqual(out.results[0].agencies, ["Example Agency"]);
});

test("property_records_links returns official NY/FL links, no network", async () => {
  const { fetchImpl, calls } = mockFetch({});
  const ny = await callTool("property_records_links", { state: "NY" }, { fetchImpl, env: {} });
  assert.ok(ny.results.some((r) => r.url.includes("a836-acris.nyc.gov")));
  assert.match(ny.note, /No free property-records API/);
  const fl = await callTool("property_records_links", { state: "FL", county: "Miami-Dade" }, { fetchImpl, env: {} });
  assert.ok(fl.results.length >= 1 && fl.results.every((r) => /miami/i.test(r.county)));
  assert.equal(calls.length, 0);
  await assert.rejects(callTool("property_records_links", { state: "TX" }, { fetchImpl, env: {} }), /state/);
});

test("business_registry_links returns official NY/DE links, no network", async () => {
  const { fetchImpl, calls } = mockFetch({});
  const de = await callTool("business_registry_links", { state: "DE", query: "Example LLC" }, { fetchImpl, env: {} });
  assert.ok(de.results.some((r) => r.url.includes("icis.corp.delaware.gov")));
  assert.match(de.note, /no free public search API/);
  const ny = await callTool("business_registry_links", { state: "NY" }, { fetchImpl, env: {} });
  assert.ok(ny.results.some((r) => r.url.includes("apps.dos.ny.gov")));
  assert.equal(calls.length, 0);
});

test("loc_search retries once after a timeout/network failure (slow loc.gov)", async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    if (calls === 1) { const e = new Error("aborted"); e.name = "AbortError"; throw e; }
    return { ok: true, status: 200, json: async () => ({ pagination: { of: 1 }, results: [{ title: "Albany Smith", url: "https://www.loc.gov/item/1/" }] }), text: async () => "" };
  };
  const out = await callTool("loc_search", { query: "Albany Smith" }, { fetchImpl, env: {} });
  assert.equal(calls, 2);
  assert.equal(out.results[0].title, "Albany Smith");
});

test("chronicling_america_search retries once on HTTP 5xx, then succeeds", async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    if (calls === 1) return { ok: false, status: 503, json: async () => ({}), text: async () => "busy" };
    return { ok: true, status: 200, json: async () => ({ pagination: { of: 0 }, results: [] }), text: async () => "" };
  };
  const out = await callTool("chronicling_america_search", { query: "Albany Smith" }, { fetchImpl, env: {} });
  assert.equal(calls, 2);
  assert.equal(out.total, 0);
});
