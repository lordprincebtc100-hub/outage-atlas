# Downtime Calculator

[Open the calculator](https://lordprincebtc100-hub.github.io/outage-atlas/) · [Technical design](docs/ARCHITECTURE.md)

## How long was the service down?

Imagine a shop that cannot take orders when either its website or its payment system fails. If both fail at once, adding the two outage lengths counts some minutes twice.

## How it works

Enter each outage as a pair of times in milliseconds, with the start first and the finish second. The calculator puts them in order, joins periods that overlap or touch, then adds the lengths of the joined periods.

## Try it in your browser

1. Copy `[[0,900000],[600000,1200000],[1800000,2100000]]` into the box, including the square brackets.
2. The three outages cover minutes 0–15, 10–20 and 30–35.
3. Select **Analyze**. Your browser does the calculation on your device.

**Reading the report** — Downtime Ms is 1,500,000 (25 minutes). Episodes is 2 because the first two outages join into one. Longest Ms is 1,200,000 (20 minutes). Adding all three separately would give 30 minutes.

Only combine outages that affect the service you are measuring. The calculation assumes the service was unavailable throughout each period.

Choose **Download JSON** to save a copy of the results as a text file, or **Clear** to start again.

---

## Overlapping incidents

A 20–40 ms incident sits inside a 0–100 ms outage. Extending the outage to 110 ms gives one episode lasting 110 ms. Adding the incident durations would overstate downtime.

[Calculation](src/engine.ts) · [Regression test](tests/check.mjs) · [Related work: Response Time Checker](https://github.com/lordprincebtc100-hub/tail-gauge) · [Portfolio](https://github.com/lordprincebtc100-hub/data-analysis-portfolio)

## Developer quickstart

Install Node.js 24 and run from the repository root.

```sh
npm ci
npm test
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

Open http://127.0.0.1:8080 in a modern browser. On Windows use `py -3` for Python. Paste `[[10,25],[18,30],[40,55]]` and choose **Analyze** with default settings. Expect `{"downtimeMs": 35, "episodes": 2, "longestMs": 20}`. Download the report as JSON or clear the form.

## Contract

Pairs of start and exclusive end timestamps in milliseconds. Use two nonnegative safe integers per pair with start strictly before end. The fixed interval semantics require no tuning. Supply 1 through 1,000,000 entries and at most 32 million characters to the text interface. Send integer literals without decimals or exponents. JSON numbers are parsed as IEEE 754 doubles before validation.

Order intervals by start. A start beyond the current frontier creates a separate episode. Otherwise only the uncovered suffix adds time. Touching incidents form one continuous episode. Since all intervals share a clock, the union cannot exceed the maximum endpoint. O(n log n) time and O(n) space. This measures any-service impact and assumes each incident is fully user-visible.

## Integration

```js
import { analyze } from "./dist/engine.js"
console.log(analyze([[10,25],[18,30],[40,55]]))
```

Use `run(text)` for JSON. Invalid inputs throw synchronously. Both functions leave caller arrays unchanged. Use `npm run build` before importing. The package exports the engine and its declarations.

**Batch pipeline** — feed a single JSON array from an export job. The optional argument overrides the default parameter where applicable.

```sh
node examples/batch.mjs < batch.json > report.json
```

**Observability pipeline** — extract `interval` from each newline-delimited JSON record and emit Prometheus text samples at default settings. Use one independent batch per invocation. Stage the output in a temporary file and rename on success for a node_exporter textfile collector.

```sh
node examples/telemetry.mjs < events.ndjson > report.tmp && mv report.tmp report.prom
```

Example events.ndjson

```jsonl
{"interval": [10, 25]}
{"interval": [18, 30]}
{"interval": [40, 55]}
```

## Benchmark

Run `npm run bench`. This snapshot uses 50,000 synthetic observations, seed 17, default settings, five warmups and 31 timed calls per isolated Node process. Throughput uses median time. Peak resident memory includes the runtime, input generation and warmups. The engine validates input while the independent reference assumes valid data. Parsing and rendering are excluded. Hardware and scheduler load affect these numbers.

v24.22.3 linux x64 INTEL(R) XEON(R) PLATINUM 8573C

| Method | Median ms | p95 ms | Rows/s | Peak RSS MiB |
|---|---:|---:|---:|---:|
| Frontier merge | 76.993 | 134.226 | 649408 | 62.8 |
| Endpoint sweep | 670.132 | 1354.135 | 74612 | 260.9 |

## Deployment and maintenance

Run `npm run build` and publish only `dist/` on an HTTPS static host with JavaScript MIME types and module workers enabled. [Live application](https://lordprincebtc100-hub.github.io/outage-atlas/). GitHub Pages publishes the root of main on push. Run `npm test` and commit the refreshed root HTML, JavaScript and CSS alongside source changes. CI checks those files on three operating systems. Branch publishing runs independently of CI. The manual deploy job is for installations configured with GitHub Actions as the Pages source. See [architecture](docs/ARCHITECTURE.md), [contributing](CONTRIBUTING.md), [security](SECURITY.md) and [MIT license](LICENSE).

## Release and privacy

Check affected populations before treating combined intervals as downtime for every customer. See the [deployment, data handling and recovery checklist](RELEASE.md).

## Operational report

Merged intervals counts records absorbed when overlapping or touching outages are combined. Mean episode duration divides total downtime by distinct episodes. A service availability percentage needs an explicit monitoring period.

### Optional retrospective availability objective (SLO)
For a complete, fixed monitoring window, enter its start and exclusive end millisecond timestamps and an availability objective from 0 to 100% (up to two decimal places). Leave both window fields blank for the original report. Example: enter `[[0,15],[12,25],[90,105]]`, window 10–100 ms, and target 90%. Known downtime is 25 ms, the maximum permitted whole-millisecond downtime is 9 ms, and the excess is 16 ms. The JSON export records the monitoring boundaries, uptime, availability, target, observations inside/outside the window, and remaining/excess downtime budget. Empty `[]` is accepted **only in windowed mode**, and means zero recorded outages, not independent uptime evidence. Use complete monitoring records for one service; include incidents crossing both boundaries and planned outages unless your separately agreed objective excludes them. No contractual SLA, live monitoring, alerting, or data completeness guarantee is implied.

For Node callers, the additional API `availabilityReport(text, { startMs, endMs, targetAvailabilityPercent: "99.9" })` validates every input interval, clips it to the window, and computes the exact whole-millisecond budget using integer basis points and bigint arithmetic. Original `run` and `analyze` stay unchanged. The browser JSON export includes the observation count. The existing run and analyze functions retain their original result shape.
