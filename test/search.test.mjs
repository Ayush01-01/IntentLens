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

test("web search passes the full query, paginates beyond three and omits credentials", async t => {
  const q = "tea & coffee + मिठाई";
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const target = new URL(url);
    requests.push([target.origin, target.searchParams.get("q"), target.searchParams.get("page"),
      options.credentials, options.headers]);
    const start = target.searchParams.get("page") === "1" ? 0 : 9;
    return Response.json({ hasNext: start === 0, results: [
      ...Array.from({ length: 10 }, (_, i) => ({ title: "Tea " + (start + i),
        url: "https://example.com/" + (start + i) + "?utm_medium=ads", description: "Samples" })),
      { title: "Unverified", url: "https://generated.test/", source: "generated" },
      { title: "Invalid", url: "javascript:void(0)" }, null, { title: 123, url: "https://invalid.test/" },
    ] });
  });
  const pages = [];
  for (const page of ["1", "2"]) {
    const response = await handleSearch({ q, role: "standard", source: "auto", page },
      { provider: "tavily", key: "private" });
    assert.equal(response.status, 200);
    const [group] = (await response.json()).groups;
    assert.equal(group.results.length, 10);
    assert.equal(group.hasNext, page === "1");
    assert.equal(group.page, Number(page));
    pages.push(...group.results);
  }
  assert.deepEqual(requests, ["1","2"].map(n => ["https://puri.li", q, n, "omit", undefined]));
  assert.equal(rank(pages, q, "standard", true).length, 19);
  for (const page of ["0","-2","1.2","NaN"]) {
    assert.equal((await handleSearch({ q, source: "auto", page })).status, 400);
  }
});

test("role searches expand any topic and only feature exact company matches", async t => {
  t.mock.method(globalThis, "fetch", async url => Response.json({ hasNext: false, results: [
    { title: new URL(url).searchParams.get("q"), url: "https://example.com/article" },
  ] }));
  const { groups } = await search({ q: "Slack vs Teams", source: "auto" });
  assert.deepEqual(groups.map(g => g.results[0].title), [
    "Slack vs Teams pricing", "Slack vs Teams security", "Slack vs Teams API rate limits",
  ]);
  assert.deepEqual(groups.map(g => g.results.length), [1, 1, 1]);
  const exact = await search({ q: "Slack", source: "auto", role: "engineering" });
  assert.equal(exact.groups[0].results.length, 4);
  assert.match(exact.groups[0].results[0].title, /limit/i);
});

test("first page failure labels fallback sources and subsequent failures allow retry", async t => {
  const mock = t.mock.method(globalThis, "fetch", async url => url.startsWith("https://puri.li/")
    ? new Response(null, { status: 503 })
    : Response.json({ pages: [{ key: "Green_tea", title: "Green tea", description: "Tea leaves" }] }));
  const params = { source: "auto", role: "standard", q: "green tea" };
  const [group] = (await search(params)).groups;
  assert.equal(group.provider, "wikipedia");
  assert.equal(group.results[0].url, "https://en.wikipedia.org/wiki/Green_tea");
  assert.equal(group.hasNext, false);
  assert.equal((await handleSearch({ ...params, page: 2 })).status, 502);
  const [offline] = (await search({ ...params, q: "Slack" })).groups;
  assert.equal(offline.provider, "local");
  assert.equal(offline.results.length, 3);
  assert.equal(mock.mock.callCount(), 4);
});
