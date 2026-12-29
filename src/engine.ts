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
function validateRows(a: readonly Observation[], allowEmpty = false) {
  if (!Array.isArray(a) || (!allowEmpty && a.length === 0) || a.length > 1000000)
    throw new RangeError(allowEmpty ? "Provide 0 to 1,000,000 observations" : "Provide 1 to 1,000,000 observations");
  for (let i = 0; i < a.length; i++)
    if (!validRow(a[i]))
      throw new TypeError("Invalid observation at index " + i);
}
export function analyze(a: readonly Observation[], k = 1) {
  validateRows(a);
  if (!Number.isSafeInteger(k) || k < 1 || k > 2147483647)
    throw new RangeError("Parameter must be an integer from 1 to 2147483647");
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

/** A retrospective, time-based SLO window. End timestamps remain exclusive. */
export type ReportingWindow = {
  startMs: number;
  endMs: number;
  targetAvailabilityPercent: string;
};
function targetBasisPoints(target: unknown): number {
  if (typeof target !== "string" || !/^(?:100(?:\.0{1,2})?|(?:0|[1-9]\d?)(?:\.\d{1,2})?)$/.test(target))
    throw new RangeError("Availability target must be 0 to 100 percent, with up to two decimal places");
  const [whole = "0", fractional = ""] = target.split(".");
  return Number(whole) * 100 + Number(fractional.padEnd(2, "0"));
}

/**
 * Clip known outages to the supplied window, then reconcile the union against
 * the exact integer-ms budget. Requires complete observation for that window;
 * the absence of a reported outage is not independently verified uptime.
 */
export function availabilityReport(text: string, window: ReportingWindow) {
  const values = parseBatch(text);
  validateRows(values, true);
  const { startMs, endMs, targetAvailabilityPercent } = window;
  if (!integer(startMs) || !integer(endMs) || startMs >= endMs)
    throw new RangeError("Monitoring window requires two nonnegative safe-integer timestamps with start before end");
  const bps = targetBasisPoints(targetAvailabilityPercent);
  const clipped: Observation[] = [];
  for (const [lo, hi] of values as Observation[]) {
    const start = Math.max(lo, startMs), end = Math.min(hi, endMs);
    if (start < end) clipped.push([start, end]);
  }
  const report = clipped.length
    ? analyze(clipped)
    : { downtimeMs: 0, episodes: 0, longestMs: 0 };
  const windowMs = endMs - startMs;
  const uptimeMs = windowMs - report.downtimeMs;
  // Integer basis points + bigint prevent floating rounding from falsely
  // approving a breach at precise ms boundaries, even near MAX_SAFE_INTEGER.
  const allowedDowntimeMs = Number(BigInt(windowMs) * BigInt(10000 - bps) / 10000n);
  return {
    ...report,
    observations: values.length,
    inWindowObservations: clipped.length,
    outOfWindowObservations: values.length - clipped.length,
    mergedIntervals: clipped.length - report.episodes,
    meanEpisodeMs: report.episodes === 0 ? 0 : report.downtimeMs / report.episodes,
    windowStartMs: startMs,
    windowEndMs: endMs,
    windowMs,
    uptimeMs,
    availabilityPercent: 100 * (uptimeMs / windowMs),
    targetAvailabilityPercent: bps / 100,
    allowedDowntimeMs,
    remainingBudgetMs: Math.max(0, allowedDowntimeMs - report.downtimeMs),
    excessDowntimeMs: Math.max(0, report.downtimeMs - allowedDowntimeMs),
  };
}
