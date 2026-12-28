export function reference(a, k = 1) {
  const events = a
    .flatMap(([x, y]) => [
      [x, 1],
      [y, -1],
    ])
    .sort(([x, d], [y, e]) => x - y || e - d);
  let downtimeMs = 0,
    episodes = 0,
    longestMs = 0,
    start = 0,
    depth = 0;
  for (const [t, d] of events) {
    if (!depth) {
      episodes++;
      start = t;
    }
    depth += d;
    if (!depth) {
      downtimeMs += t - start;
      longestMs = Math.max(longestMs, t - start);
    }
  }
  return { downtimeMs, episodes, longestMs };
}
export function generate(n, seed = 17) {
  function rnd() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % 10000;
  }
  return Array.from({ length: n }, () => {
    const x = rnd();
    return [x, x + 1 + (rnd() % 20)];
  });
}
