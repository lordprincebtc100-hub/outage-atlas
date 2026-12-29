import { availabilityReport, operationalReport } from "./engine.js";
export function handle({ text, parameter, window }) {
    try {
        return { report: window === undefined ? operationalReport(text, parameter) : availabilityReport(text, window) };
    }
    catch (e) {
        return {
            error: e instanceof SyntaxError
                ? "Invalid JSON. Check brackets and commas."
                : e instanceof Error
                    ? e.message
                    : "Analysis failed",
        };
    }
}
self.onmessage = (event) => self.postMessage(handle(event.data));
