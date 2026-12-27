import { countTokens } from "gpt-tokenizer/encoding/cl100k_base";
import { MAX_CHARS, MAX_QUESTION } from "./page-source.mjs";

const stop = new Set(("a about an and are as at be by can could did do does for from get has have how i if in is it its " +
  "make many may me my of on or our per should that the their there they this to was we what when where which " +
  "who why will with would you your").split(" "));
const count = value => countTokens(value, { disallowedSpecial: new Set() });
const sentences = new Intl.Segmenter("en", { granularity: "sentence" });
const terms = str => (str.normalize("NFKC").match(/[\p{L}\p{N}\p{M}]+/gu) || [])
  .filter(word => word === "GET" || !stop.has(word.toLowerCase()))
  .map(word => word.toLowerCase().replace(/([a-z]{3}[^s])s$/, "$1"));

function candidates(text) {
  const parts = [];
  let heading = [];
  let header;
  for (const line of text.matchAll(/[^\n\r]+/g)) {
    const raw = line[0];
    if (!raw.trim() || /^\s*\|?[- :|]+\|?\s*$/.test(raw)) continue;
    const isTitle = /^\s*#{1,6}\s/.test(raw);
    const table = raw.includes("|") && raw.length < 650;
    if (!table) header = undefined;
    const units = table ? [{ index: 0, segment: raw }] : sentences.segment(raw);
    for (const { segment, index } of units) {
      // Bound long runs of unpunctuated text while preserving exact source offsets.
      for (const chunk of segment.matchAll(/.{1,500}(?:\s|$)|.{1,500}/gu)) {
        const body = chunk[0].trim();
        if (!body) continue;
        const start = line.index + index + chunk.index + chunk[0].indexOf(body);
        const clean = body.replace(/\]\(https?:\/\/[^)]*\)/gi, "]").replace(/https?:\/\/\S+/gi, "");
        const words = terms(clean);
        if (!words.length) continue;
        if (isTitle) heading = words.slice(0, 20);
        const row = { start, end: start + body.length, words, heading, isTitle, clean, header };
        if (table && !header && !/\d/.test(clean)) header = row;
        parts.push(row);
      }
    }
  }
  return parts;
}

// Score exact source spans. Rare words, neighboring terms and numbers help distinguish
// closely related facts, such as two rows of a rate-limit table.
function locate(text, question) {
  const query = terms(question);
  if (!query.length) return null;
  const parts = candidates(text);
  const weights = new Map();
  for (const word of new Set(query)) {
    let freq = 0;
    for (const part of parts) if (part.words.includes(word)) freq++;
    weights.set(word, Math.log(1 + (parts.length + 1) / (freq + 1)));
  }
  const numeric = /\b(how many|how much|how long|limit|maximum|minimum|quota|price|cost|rate)\b/i.test(question);
  let best = null;
  let high = 0;
  for (const row of parts) {
    const words = new Set(row.words);
    let value = 0, matches = 0;
    for (const [word, weight] of weights) {
      if (words.has(word)) { value += weight; matches++; }
      else if (row.header?.words.includes(word)) value += weight * .72;
      else if (row.heading.includes(word)) value += weight * .32;
      else if (/^\d+$/.test(word)) value -= weight * .8;
    }
    const tableValue = row.clean.includes("|") && /\d/.test(row.clean);
    if (!matches || (weights.size > 2 && matches < 2 && !tableValue)) continue;
    const sequence = " " + row.words.join(" ") + " ";
    for (let i = 1; i < query.length; i++) {
      if (sequence.includes(" " + query[i-1] + " " + query[i] + " ")) value += 1.5;
    }
    if (numeric && /\d/.test(row.clean)) value *= 1.4;
    if (tableValue) value *= 1.35;
    if (row.isTitle || /^\s*[-*]?\s*\[[^\]]+\]\s*$/.test(row.clean)) value *= .48;
    value /= 1 + row.words.length / 90;
    if (value > high) { best = row; high = value; }
  }
  return best;
}

export function extractPassage(text, question) {
  if (typeof text !== "string" || !text.trim() || text.length > MAX_CHARS)
    throw new Error("Use between 1 and 200,000 characters of source text.");
  if (typeof question !== "string" || !question.trim() || question.length > MAX_QUESTION)
    throw new Error("Enter a question of up to 300 characters.");
  question = question.trim();
  const match = locate(text, question);
  const input = count(text);
  if (!match) return { question, matched: false, inputTokens: input };
  const { end } = match;
  // Keep an adjacent table header when it supplies the units or column names.
  const start = match.header && !/[\p{L}\p{N}]/u.test(text.slice(match.header.end, match.start)) &&
    end - match.header.start <= 450 &&
    count(text.slice(match.header.start, end)) * 10 <= input * 3 ? match.header.start : match.start;
  const passage = text.slice(start, end);
  const output = count(passage);
  return {
    question, matched: true, passage, start, end,
    tokens: {
      encoding: "cl100k_base", source: input, passage: output,
      savedPercent: Math.floor(1000 * (input - output) / input) / 10,
      targetMet: output * 10 <= input * 3,
    },
  };
}
