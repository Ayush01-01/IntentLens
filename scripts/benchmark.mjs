import { writeFile } from "node:fs/promises";
import { readPage } from "../lib/page-source.mjs";
import { evaluatePage } from "../lib/benchmark.mjs";
import { summarize } from "../lib/metrics.mjs";

const fixtures = [
  ["GitHub", "https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api", [
    ["How many unauthenticated REST requests can I make per hour?", "60 requests per hour"],
    ["How many Git LFS objects are processed in a batch by default?", "100 Git LFS objects"],
    ["How many concurrent requests are allowed?", "100 concurrent requests"],
    ["How many points per minute are allowed for REST API endpoints?", "900 points per minute"],
  ]],
  ["Slack", "https://docs.slack.dev/apis/web-api/rate-limits/", [
    ["What is the minimum number of requests per minute for a Tier 2 method?", "Tier 2 | 20+ per minute"],
    ["How many Events API deliveries are allowed per app per workspace in an hour?", "30,000 deliveries"],
    ["What is the Web API Tier 4 limit per minute?", "Tier 4 | 100+ per minute"],
    ["How many incoming webhooks can I send per second?", "Incoming webhooks | 1 per second"],
  ]],
  ["Notion", "https://developers.notion.com/reference/request-limits", [
    ["What is the per-connection request limit on the Enterprise plan?", "Enterprise | 600 requests per minute"],
    ["How long can an email address be?", "Any email | 200 characters"],
    ["How many characters can a phone number have?", "Any phone number | 200 characters"],
    ["What is the maximum payload size in block elements?", "1000 block elements"],
  ]],
  ["Linear", "https://linear.app/developers/rate-limiting", [
    ["How many requests per hour can I make using an API key?", "2,500 requests per hour"],
    ["How many complexity points are allowed per hour for unauthenticated requests?", "100,000 points per hour"],
    ["How many unauthenticated requests are allowed per hour?", "600 requests per hour"],
    ["What algorithm do the rate limiters use?", "leaky bucket"],
  ]],
  ["Asana", "https://developers.asana.com/docs/rate-limits", [
    ["How many search API calls can I make per minute?", "60 requests per minute"],
    ["How many concurrent GET requests can I send?", "GET | 50"],
    ["How many requests per minute are allowed on a paid domain?", "Paid | 1,500"],
    ["How many concurrent export jobs are allowed per user?", "5 concurrent jobs per user"],
  ]],
];

const pages = [];
for (const [name, url, prompts] of fixtures) {
  const { text } = await readPage(url);
  const page = evaluatePage({ name, url, cases: prompts.map(([question, expected]) => ({ question, expected })) }, text);
  pages.push(page);
  const { retained, questions, source, passage } = page.totals;
  console.log(name, retained + "/" + questions, "retained,", source, "→", passage, "tokens");
  for (const row of page.cases) if (!row.retained) console.log(row.present ? "Miss" : "Source changed", row.question);
}
const totals = summarize(pages.flatMap(page => page.cases));
const report = {
  measuredAt: new Date().toISOString(),
  method: "Count the reader text once per question. Check the top passage for the expected phrase ignoring case, Markdown emphasis and separators. Credit no savings for misses in withFallback. Exclude questions and JSON metadata from passage counts.",
  pages, totals,
};
await writeFile("lib/benchmark.json", JSON.stringify(report, null, 2) + "\n");
console.log("Overall", totals);
