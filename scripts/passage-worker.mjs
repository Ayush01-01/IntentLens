import { count, extractPassage } from "../lib/passages.mjs";
import { evaluatePage } from "../lib/benchmark.mjs";

self.onmessage = ({ data }) => {
  try {
    let result;
    if (data.mode === "search") {
      result = { query: count(data.query), results: count(data.json) };
    } else if (data.mode === "benchmark") {
      result = evaluatePage(data.page, data.text);
    } else {
      result = extractPassage(data.text, data.question);
    }
    self.postMessage({ result });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
