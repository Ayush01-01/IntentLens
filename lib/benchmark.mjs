import { extractPassage } from "./passages.mjs";
import { summarize } from "./metrics.mjs";

// Allow Markdown emphasis, whitespace and table separators to vary. Match complete
// words and numeric values so "60 requests" cannot match "160 requests".
function containsFact(text, expected) {
  const normalize = value => " " + value.toLowerCase().replace(/[*_`]/g, "")
    .replace(/(?<=\d),(?=\d{3}\b)/g, "")
    .replace(/[^\p{L}\p{N}+]+/gu, " ").trim() + " ";
  return normalize(text).includes(normalize(expected));
}

export function evaluatePage({ name, url, cases }, text) {
  const rows = cases.map(({ question, expected }) => {
    const match = extractPassage(text, question);
    const present = containsFact(text, expected);
    return {
      question, expected, present,
      retained: match.matched && containsFact(match.passage, expected),
      source: match.tokens?.source ?? match.inputTokens, returned: match.tokens?.passage ?? 0,
      targetMet: match.tokens?.targetMet ?? false,
    };
  });
  return { name, url, cases: rows, totals: summarize(rows) };
}
