import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { savings, addUsage, emptyUsage, summarize } from "../lib/metrics.mjs";
import { evaluatePage } from "../lib/benchmark.mjs";
import { readPage } from "../lib/page-source.mjs";
import { count, extractPassage } from "../lib/passages.mjs";

test("passage totals count matches only and weight each token equally", () => {
  const first = addUsage(emptyUsage, savings(100, 30));
  assert.equal(addUsage(first, undefined), first);
  const second = addUsage(first, savings(900, 40));
  assert.deepEqual(second, { source: 1000, passage: 70, matches: 2 });
  const combined = savings(second.source, second.passage);
  assert.equal(combined.saved, 930);
  assert.equal(combined.savedPercent, 93);
  assert.deepEqual(emptyUsage, { source: 0, passage: 0, matches: 0 });
  assert.equal(savings(0, 0).savedPercent, 0);
  assert.equal(savings(100, 30).targetMet, true);
  assert.equal(savings(10000, 3001).targetMet, false);
  assert.equal(savings(10000, 3001).savedPercent, 69.9);
  assert.equal(savings(10000, 1).savedPercent, 99.9);
});

test("token counts account for exact extracted text and a no-match has no savings", () => {
  const text = "Logs rotate after 10 days.\n" + "Server locations vary by region. ".repeat(15);
  const match = extractPassage(text, "When do logs rotate?");
  assert.equal(match.tokens.source, count(text));
  assert.equal(match.tokens.passage, count(match.passage));
  assert.equal(match.tokens.saved, count(text) - count(match.passage));
  const miss = extractPassage(text, "Penguin migration");
  assert.equal(miss.inputTokens, count(text));
  assert.equal(miss.tokens, undefined);
});

test("the conservative benchmark charges a full source for every missed phrase", () => {
  const result = summarize([
    { source: 100, returned: 10, retained: true, targetMet: true },
    { source: 500, returned: 1, retained: false, targetMet: true },
    { source: 400, returned: 300, retained: true, targetMet: false },
  ]);
  assert.equal(result.retained, 2);
  assert.equal(result.passed, 1);
  assert.equal(result.saved, 689);
  assert.equal(result.withFallback.passage, 810);
  assert.equal(result.withFallback.savedPercent, 19);
});

test("phrase matching preserves number boundaries and ignores Markdown emphasis", () => {
  const cases = ["1600 requests", "600 requests", "60 requests"].map(expected =>
    ({ question: "How many requests per hour?", expected }));
  const page = evaluatePage({ cases }, "The limit is **1,600** requests per hour.");
  assert.deepEqual(page.cases.map(c => c.retained), [true, false, false]);
  assert.equal(page.totals.retained, 1);
  assert.equal(page.totals.passed, 0);
});

test("the reader excludes trailing site build data but preserves ordinary JSON", async t => {
  let text = 'Guide\n{"docsConfig":"a code example"}';
  const original = text;
  t.mock.method(globalThis, "fetch", async () => new Response("Markdown Content:\n" + text));
  const url = "https://example.org/guide";
  assert.equal((await readPage(url)).text, original);
  text += '\n{"docsConfig":{}}{"page":{},"deploymentId":"a","buildId":"b"}';
  assert.equal((await readPage(url)).text, original);
});

test("the published report can be recomputed from its twenty case records", async () => {
  const report = JSON.parse(await readFile(new URL("../lib/benchmark.json", import.meta.url)));
  assert.equal(report.pages.length, 5);
  for (const page of report.pages) {
    assert.equal(page.cases.length, 4);
    assert.deepEqual(page.totals, summarize(page.cases));
    for (const c of page.cases) {
      assert.equal(c.retained && !c.present, false);
      assert.ok(c.source > 0 && c.returned >= 0);
      assert.equal(c.targetMet, c.returned > 0 && c.returned * 10 <= c.source * 3);
    }
  }
  assert.deepEqual(report.totals, summarize(report.pages.flatMap(p => p.cases)));
});
