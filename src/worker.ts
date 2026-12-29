import { availabilityReport, operationalReport } from "./engine.js";
import type { ReportingWindow } from "./engine.js";
export type RequestData = { text: string; parameter: number; window?: ReportingWindow };
export type Reply = { report: ReturnType<typeof operationalReport> | ReturnType<typeof availabilityReport> } | { error: string };
export function handle({ text, parameter, window }: RequestData): Reply {
  try {
    return { report: window === undefined ? operationalReport(text, parameter) : availabilityReport(text, window) };
  } catch (e) {
    return {
      error:
        e instanceof SyntaxError
          ? "Invalid JSON. Check brackets and commas."
          : e instanceof Error
            ? e.message
            : "Analysis failed",
    };
  }
}
self.onmessage = (event: MessageEvent<RequestData>) =>
  self.postMessage(handle(event.data));
