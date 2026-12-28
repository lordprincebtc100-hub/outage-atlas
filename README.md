# OutageAtlas

Calculate downtime without double counting concurrent incidents. This local web application and strict TypeScript library use frontier merge. The browser processes each batch in a dedicated worker. No server, API credentials or runtime packages are required.

## Quickstart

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
