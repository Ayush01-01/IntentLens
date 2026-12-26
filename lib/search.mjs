import corpus from "./index.json" with { type: "json" };
import { profiles, roles, queryFor } from "./roles.mjs";

export const companies = Object.keys(corpus);
const pages = companies.flatMap(company => corpus[company].map(([url, title, snippet]) => ({
  url: "https://" + url, title, snippet, company,
})));
const owners = new Map(pages.map(page => [new URL(page.url).hostname, page.company]));

const signals = {
  sales: [
    [/pricing|price|fees/, 10],
    [/plans?|tiers?|subscriptions?/, 6],
    [/billing|paid|seats?|costs?|quote|sales|enterprise/, 5],
  ],
  security: [
    [/incident|breach|advisory|disclosure|postmortem/, 16],
    [/security|trust|cybersecurity/, 7],
    [/compliance|certifications?|soc 2|privacy|encryption|audits?|safeguards/, 5],
  ],
  engineering: [
    [/rate limit|rate limiting|request limits?|api limits?|quotas?/, 18],
    [/apis?|graphql|rest|sdk/, 7],
    [/docs|developer|reference/, 4],
    [/oauth|authentication|authorization|tokens?|webhooks?|integration/, 5],
  ],
};

const normalize = text => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function roleScore(page, role) {
  if (role === "standard") return 0;
  const title = normalize(page.title);
  const path = normalize(new URL(page.url).pathname);
  const summary = normalize(page.snippet);
  let score = role === "sales" && /^(pricing|plans)$/.test(path) ? 8 : 0;
  for (const [pattern, weight] of signals[role]) {
    if (pattern.test(title)) score += weight;
    else if (pattern.test(path)) score += weight * 0.65;
    else if (pattern.test(summary)) score += weight * 0.3;
  }
  return score;
}

function localCandidates(q) {
  const query = normalize(q);
  if (!query) return [];
  const words = query.split(" ");
  const named = companies.filter(company => words.includes(company.toLowerCase()));
  if (named.length) return pages.filter(page => named.includes(page.company));
  const terms = words.filter(word => word.length > 1 && !["the", "and", "for", "of", "how", "is", "to"].includes(word));
  if (!terms.length) return [];
  return pages.filter(page => {
    const text = normalize([page.company, page.title, page.snippet, page.url].join(" "));
    return terms.every(word => text.includes(word));
  });
}

function cleanUrl(input) {
  try {
    const url = new URL(input);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return null;
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_.*|gclid|fbclid|ref|referrer|trk|sid|_rsc|msclkid)$/i.test(key)) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    return url;
  } catch {
    return null;
  }
}

export function rank(candidates, q, role, preserveOrder = false) {
  const ranked = [];
  const terms = normalize(q).split(" ");
  for (const [index, candidate] of candidates.entries()) {
    const url = cleanUrl(candidate.url);
    if (!url || !candidate.title?.trim()) continue;
    const page = {
      url: url.href,
      title: candidate.title.trim().slice(0, 200),
      snippet: (candidate.snippet || "").replace(/\s+/g, " ").trim().slice(0, 380),
      company: owners.get(url.hostname) || null,
    };
    const host = url.hostname.replace(/^www\./, "");
    const path = url.pathname.replace(/^\/[a-z]{2}(-[a-z]{2})?(?=\/)/i, "").replace(/\/$/, "");
    const urlKey = host + path + url.search;
    const titleKey = host + " " + normalize(page.title);
    const titleWords = normalize(page.title).split(" ");
    const focus = terms.filter(term => term !== page.company?.toLowerCase() && titleWords.includes(term));
    const official = terms.some(term => host.split(".").includes(term)) || terms.includes(page.company?.toLowerCase());
    const relevance = roleScore(page, role) + focus.length * 2 + (official ? 3 : 0);
    const score = preserveOrder ? -index : relevance + 2 / (index + 1);
    ranked.push({ page, urlKey, titleKey, score });
  }
  const seen = new Set();
  const top = [];
  for (const { page, urlKey, titleKey } of ranked.sort((a, b) => b.score - a.score)) {
    if (seen.has(urlKey) || seen.has(titleKey)) continue;
    top.push(page);
    seen.add(urlKey);
    seen.add(titleKey);
    if (top.length === 3) break;
  }
  return top;
}

export function configuredProvider() {
  if (process.env.TAVILY_API_KEY?.trim()) return "tavily";
  if (process.env.FIRECRAWL_API_KEY?.trim()) return "firecrawl";
  return null;
}

async function webCandidates(query, provider, key, signal) {
  const tavily = provider === "tavily";
  const endpoint = tavily ? "https://api.tavily.com/search" : "https://api.firecrawl.dev/v2/search";
  const body = tavily
    ? { query, max_results: 8, search_depth: "basic", auto_parameters: false, include_answer: false }
    : { query, limit: 8, sources: ["web"] };
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    if ([401, 403].includes(response.status)) throw new Error("Check the API key and provider access.");
    if ([402, 429].includes(response.status)) throw new Error("Search quota or rate limit reached. Try again later.");
    throw new Error("The search provider could not complete this query.");
  }
  const data = await response.json();
  const results = tavily ? data.results : data.data?.web;
  if (!Array.isArray(results)) throw new Error("Unexpected provider response.");
  return results.filter(item => typeof item?.title === "string").map(item => ({
    title: item.title, url: item.url, snippet: String(item.content || item.description || ""),
  }));
}

export async function search({ q, role = "all", source = "local", provider, key, signal }) {
  const selected = role === "all" ? roles : [role];
  const candidates = source === "local" ? localCandidates(q) : [];
  const groups = await Promise.all(selected.map(async id => {
    const query = queryFor(q, id);
    const group = { role: id, query, results: [] };
    try {
      const items = source === "local" ? candidates : await webCandidates(query, provider, key, signal);
      group.results = rank(items, q, id, source === "web" && id === "standard");
    } catch (error) {
      if (source === "local") throw error;
      group.error = error.name === "TimeoutError" ? "Search timed out. Try again."
        : error.constructor === Error ? error.message : "Could not reach the search provider.";
    }
    return group;
  }));
  return { q, role, source, provider: source === "web" ? provider : "local", groups };
}

export async function handleSearch(params, credentials = {}) {
  const { role = "all", source = "local" } = params;
  const q = typeof params.q === "string" ? params.q.trim().replace(/\s+/g, " ") : "";
  const fail = (error, status = 400) => Response.json({ error }, { status });
  if (!q || q.length > 160) return fail("Enter a query of 1–160 characters.");
  if (role !== "all" && !Object.hasOwn(profiles, role)) return fail("Choose sales, security, engineering, standard or all.");
  if (!["web", "local"].includes(source)) return fail("Choose local or web.");
  const provider = credentials.provider || configuredProvider();
  const key = credentials.key || (provider === "tavily" ? process.env.TAVILY_API_KEY : process.env.FIRECRAWL_API_KEY);
  if (source === "web" && (!["tavily", "firecrawl"].includes(provider) || !key?.trim())) {
    return fail("Connect Tavily or Firecrawl in Search source to search the web.", 422);
  }
  const data = await search({ q, role, source, provider, key });
  const status = data.groups.every(g => g.error) ? 502 : 200;
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}
