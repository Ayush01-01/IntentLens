import { test } from "node:test";
import assert from "node:assert/strict";
import { companies, handleSearch, rank, search } from "../lib/search.mjs";

test("each indexed vendor returns three distinct perspectives and a neutral baseline", async () => {
  for (const company of companies) {
    const q = company.toLowerCase();
    const { groups } = await search({ q });
    assert.deepEqual(groups.map(group => group.role), ["sales", "security", "engineering"]);
    const links = groups.flatMap(group => group.results.map(row => row.url));
    assert.equal(new Set(links).size, 9, company);
    assert.match(groups[0].results[0].url, /pricing|plans/, company);
    assert.match(groups[1].results[0].title, /security|trust|incident/i, company);
    assert.match(groups[2].results[0].title, /limit/i, company);
    const standard = await search({ q, role: "standard" });
    assert.equal(standard.groups[0].query, q);
    assert.ok(!links.includes(standard.groups[0].results[0].url));
  }
});

test("tracking, locales, duplicate titles and unusable links do not take result slots", () => {
  const urls = ["https://example.com/pricing?utm_medium=email", "https://www.example.com/en-us/pricing/",
    "javascript:alert(1)", "https://example.com/other", "https://example.com/billing"];
  const rows = urls.map((url, i) => ({ url, title: ["Plans", "Plans US", "Pricing", "Plans", "Billing"][i] }));
  const output = rank(rows, "example", "sales");
  assert.deepEqual(output.map(page => page.url), ["https://example.com/pricing", "https://example.com/billing"]);
});

test("bad parameters and missing data are distinct outcomes", async () => {
  for (const params of [{}, { q: "a".repeat(161) }, { q: "Slack", role: "constructor" }, { q: "Slack", source: "other" }]) {
    assert.equal((await handleSearch(params)).status, 400);
  }
  const response = await handleSearch({ q: "not-a-known-company", role: "sales" });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).groups[0].results.length, 0);
});

test("Tavily failures stay isolated to their role and credentials stay out of the response", async t => {
  const mock = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://api.tavily.com/search");
    assert.equal(options.headers.Authorization, "Bearer test-only");
    const { query } = JSON.parse(options.body);
    if (query.includes("security")) return new Response(null, { status: 429 });
    return Response.json({ results: [{ url: "https://example.com/docs", title: query, content: "Sample" }] });
  });
  const response = await handleSearch({ q: "Example", source: "web" }, { provider: "tavily", key: "test-only" });
  assert.equal(mock.mock.callCount(), 3);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.deepEqual(data.groups.map(group => group.results.length), [1, 0, 1]);
  assert.match(data.groups[1].error, /quota/);
  assert.ok(!JSON.stringify(data).includes("test-only"));
});

test("one role runs one Firecrawl search and reads its web results", async t => {
  const mock = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://api.firecrawl.dev/v2/search");
    assert.match(JSON.parse(options.body).query, /API rate limits/);
    return Response.json({ data: { web: [{ title: "Limits", url: "https://example.org", description: "Request quota" }] } });
  });
  const resp = await handleSearch({ q: "Example", role: "engineering", source: "web" },
    { provider: "firecrawl", key: "test-only" });
  assert.equal(mock.mock.callCount(), 1);
  assert.equal((await resp.json()).groups[0].results[0].snippet, "Request quota");
});
