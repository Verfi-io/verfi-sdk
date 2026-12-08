import type {
  VerfiBrowserApi,
  VerfiBrowserState,
  VerfiRecordingErrorDetail,
  VerfiScriptOptions,
} from "./types.js";

export const VERFI_SDK_SCRIPT_URL = "https://sdk.verfi.io/v2/index.min.js";

/**
 * Builds the Verfi browser SDK v2 `<script async src="...">` URL.
 */
export function getVerfiScriptUrl(options: VerfiScriptOptions): string {
  if (!options.apiKey || !options.apiKey.trim()) {
    throw new Error("Verfi public apiKey (pk_...) is required");
  }
  const base = options.scriptBaseUrl || VERFI_SDK_SCRIPT_URL;
  const params = new URLSearchParams();
  params.set("apiKey", options.apiKey.trim());
  if (options.field) params.set("field", options.field);
  if (options.verticals) {
    const v = Array.isArray(options.verticals) ? options.verticals.join(",") : options.verticals;
    if (v) params.set("verticals", v);
  }
  if (options.claimMode) params.set("claimMode", options.claimMode);
  if (options.debug) params.set("debug", "true");
  return `${base}?${params.toString()}`;
}

/**
 * Returns `window.Verfi` when running in a browser where the Verfi SDK has loaded, or `null` in SSR.
 */
export function getVerfiBrowserApi(): VerfiBrowserApi | null {
  if (typeof window === "undefined" || !window.Verfi) return null;
  return window.Verfi;
}

/**
 * Returns the active proof URL (`https://proof.verfi.io/VF-xxxxxxxx`) or `null` if unavailable.
 */
export function getVerfiProof(): string | null {
  return getVerfiBrowserApi()?.getID() ?? null;
}

/**
 * Returns the current browser SDK recording state, or `null` if running server-side / not loaded.
 */
export function getVerfiState(): VerfiBrowserState | null {
  return getVerfiBrowserApi()?.getState() ?? null;
}

/**
 * Flushes the active browser recording and PII hashes to Verfi.
 * Await this in React/SPA submit handlers before calling a backend that immediately claims the session.
 */
export async function saveVerfiSession(): Promise<void> {
  const api = getVerfiBrowserApi();
  if (!api) return;
  await api.save();
}

/**
 * Subscribes to `verfi:recording-error` events dispatched on `window`.
 * Returns an unsubscribe function (safe no-op in SSR).
 */
export function onVerfiRecordingError(
  listener: (detail: VerfiRecordingErrorDetail) => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (event: Event) => {
    const custom = event as CustomEvent<VerfiRecordingErrorDetail>;
    listener(custom.detail ?? { code: "unknown" });
  };
  window.addEventListener("verfi:recording-error", handler);
  return () => window.removeEventListener("verfi:recording-error", handler);
}

export type {
  VerfiBrowserApi,
  VerfiBrowserState,
  VerfiRecordingErrorDetail,
  VerfiRecordingErrorEvent,
  VerfiScriptOptions,
} from "./types.js";
