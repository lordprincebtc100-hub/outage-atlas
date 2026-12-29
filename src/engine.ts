export type Observation = readonly [number, number];
export interface Batch {
  values: readonly Observation[];
  parameter?: number;
}
function integer(x: unknown): x is number {
  return typeof x === "number" && Number.isSafeInteger(x) && x >= 0;
}
function validRow(v: unknown): v is Observation {
  return (
    Array.isArray(v) &&
    v.length === 2 &&
    integer(v[0]) &&
    integer(v[1]) &&
    v[0] < v[1]
  );
}
export function analyze(a: readonly Observation[], k = 1) {
  if (!Array.isArray(a) || a.length === 0 || a.length > 1000000)
    throw new RangeError("Provide 1 to 1,000,000 observations");
  if (!Number.isSafeInteger(k) || k < 1 || k > 2147483647)
    throw new RangeError("Parameter must be an integer from 1 to 2147483647");
  for (let i = 0; i < a.length; i++)
    if (!validRow(a[i]))
      throw new TypeError("Invalid observation at index " + i);
  // Frontier merge

  let downtimeMs = 0,
    episodes = 0,
    end = -1,
    longestMs = 0,
    start = 0;
  for (const [lo, hi] of a.slice().sort((x, y) => x[0] - y[0])) {
    if (lo > end) {
      episodes++;
      start = lo;
      end = lo;
    }
    if (hi > end) {
      downtimeMs += hi - end;
      end = hi;
    }
    longestMs = Math.max(longestMs, end - start);
  }
  return { downtimeMs, episodes, longestMs };
}
export type Report = ReturnType<typeof analyze>;
function parseBatch(text: string) {
  if (text.length > 32000000)
    throw new RangeError("Input exceeds 32 million characters");
  // Reject lossy coercions such as 1e-400 becoming zero or a fraction
  // near MAX_SAFE_INTEGER silently rounding to a whole number.
  if (/[.eE]/.test(text))
    throw new TypeError("Use whole numbers without decimals or exponents.");
  const values: unknown = JSON.parse(text);
  if (!Array.isArray(values)) throw new TypeError("Expected a JSON array");
  return values;
}

export function run(text: string, parameter?: number): Report {
  return analyze(parseBatch(text), parameter);
}

// Keep the core API stable while making the browser export self-describing.
export function operationalReport(text: string, parameter: number) {
  const values = parseBatch(text);
  const report = analyze(values, parameter);
  const count = values.length;
  return { ...report, observations: count, mergedIntervals: count - report.episodes, meanEpisodeMs: report.downtimeMs / report.episodes };
}
