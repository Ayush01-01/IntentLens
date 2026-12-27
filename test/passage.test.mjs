import test from "node:test";
import assert from "node:assert/strict";
import { extractPassage } from "../lib/passages.mjs";
import { pageUrl, readPage } from "../lib/page-source.mjs";
import { POST } from "../app/api/passage/route.js";

const fact = "Each account allows 100 uploads per minute.";
const guide = "Use a valid project identifier when creating folders. ".repeat(40) + fact +
  " Completed uploads remain available in the library. ".repeat(15);
const question = "How many uploads can I make per minute?";
const post = value => POST(new Request("https://example.org/api/passage", {
  method: "POST", body: JSON.stringify(value),
}));

test("the agent receives an exact, measurable excerpt and no full document", async () => {
  const response = await post({ text: guide, question });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.passage, fact);
  assert.equal(guide.slice(data.start, data.end), fact);
  assert.equal(data.tokens.encoding, "cl100k_base");
  assert.equal(data.tokens.passage, 9);
  assert.ok(data.tokens.savedPercent >= 70 && data.tokens.targetMet);
  assert.ok(!JSON.stringify(data).includes("creating folders"));
});

test("similar plans, time units, unicode and control-like text remain verbatim", () => {
  const text = "Plan | Uploads per hour |\nBasic | 10 per hour |\nPro | 250 per hour |\n" + guide;
  const result = extractPassage(text, "How many uploads per hour on Pro?");
  assert.match(result.passage, /Pro \| 250/);
  assert.doesNotMatch(result.passage, /Basic/);
  const unicode = "अधिकतम सीमा १०० है।\n<|endoftext|>\n" + guide;
  assert.match(extractPassage(unicode, "अधिकतम सीमा").passage, /१००/);
});

test("short passages and irrelevant questions do not claim unsupported savings", () => {
  const short = extractPassage(fact, question);
  assert.equal(short.tokens.targetMet, false);
  assert.equal(short.tokens.savedPercent, 0);
  const none = extractPassage(guide, "Where are the flight departures?");
  assert.equal(none.matched, false);
  assert.equal(none.passage, undefined);
});

test("the reader receives only a public URL and returns only the body as source text", async t => {
  const url = "https://example.org/docs";
  const mock = t.mock.method(globalThis, "fetch", async () =>
    new Response("Title: Page\nURL Source: example\n\nMarkdown Content:\n" + guide));
  const result = await (await post({ url: url + "#section", question })).json();
  assert.equal(result.url, url);
  assert.equal(result.source, "reader");
  assert.equal(result.passage, fact);
  const [target, options] = mock.mock.calls[0].arguments;
  assert.equal(target, "https://r.jina.ai/" + url);
  assert.equal(options.credentials, "omit");
  assert.equal(options.redirect, "error");
  assert.ok(!JSON.stringify(mock.mock.calls[0].arguments).includes(question));
});

test("invalid or unavailable input never silently becomes a snippet", async t => {
  const mock = t.mock.method(globalThis, "fetch", async () => new Response("Sign in to continue"));
  for (const value of ["file:///C:/file", "http://localhost/", "https://127.0.0.1/", "https://user:password@example.com/"])
    assert.throws(() => pageUrl(value));
  for (const params of [{}, { text: "", question }, { question, text: guide, url: "https://example.com" },
    { question: " ", url: "https://example.com" }, { question, text: "x".repeat(200001) }])
    assert.equal((await post(params)).status, 400);
  assert.equal(mock.mock.callCount(), 0);
  await assert.rejects(readPage("https://example.com"), /paste/i);
  assert.equal((await post({ url: "https://example.com", question })).status, 502);
});
