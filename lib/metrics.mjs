export const encoding = "cl100k_base";

export function savings(source, used) {
  const saved = source - used;
  const targetMet = source > 0 && used * 10 <= source * 3;
  const rounded = source ? Math.round(1000 * saved / source) / 10 : 0;
  return {
    encoding, source, passage: used, saved,
    // Keep the displayed rate consistent near the target and for tiny nonempty passages.
    savedPercent: Math.min(rounded, !targetMet ? 69.9 : used > 0 ? 99.9 : 100),
    targetMet,
  };
}

export const emptyUsage = { source: 0, passage: 0, matches: 0 };

export function addUsage(previous, tokens) {
  if (!tokens) return previous;
  return {
    source: previous.source + tokens.source,
    passage: previous.passage + tokens.passage,
    matches: previous.matches + 1,
  };
}

export function summarize(rows) {
  const sum = key => rows.reduce((n, row) => n + row[key], 0);
  const total = savings(sum("source"), sum("returned"));
  // On misses charge the full page instead, so empty or incorrect passages earn no savings.
  const fallback = rows.reduce((n, row) => n + (row.retained ? row.returned : row.source), 0);
  return {
    ...total, questions: rows.length, retained: rows.filter(row => row.retained).length,
    passed: rows.filter(row => row.retained && row.targetMet).length,
    withFallback: savings(total.source, fallback),
  };
}
