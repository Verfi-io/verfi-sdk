import type {
  ClaimSessionOptions,
  ClaimSessionResponse,
  ClaimStatusResponse,
  GenericApiResponse,
  GetProofResponse,
  ListSessionsOptions,
  ListSessionsResponse,
  NativeProofData,
  ProofData,
  SearchSessionOptions,
  SearchSessionResponse,
  VerfiClientOptions,
} from "./types.js";

export const VERFI_API_BASE_URL = "https://api.verfi.io/tenant/v1";
export const VERFI_STAGING_API_BASE_URL = "https://api.staging.verfi.io/api/tenant/v1";

const VERFI_ID_PATTERN = /VF-[a-f0-9]{8}/i;
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

/**
 * Type guard that narrows `GetProofResponse["data"]` to a web session `ProofData` (with `proof_url`).
 */
export function isWebProof(data: ProofData | NativeProofData): data is ProofData {
  return typeof (data as ProofData).proof_url === "string";
}

/**
 * Extracts a canonical `VF-xxxxxxxx` session ID from either a raw ID or a `proof.verfi.io` URL.
 */
export function extractVerfiId(verfiIdOrUrl: string): string {
  const match = String(verfiIdOrUrl || "").match(VERFI_ID_PATTERN);
  if (!match) {
    throw new Error(`Invalid Verfi ID or proof URL: "${verfiIdOrUrl}". Expected VF-xxxxxxxx or https://proof.verfi.io/VF-xxxxxxxx.`);
  }
  return `VF-${match[0].slice(3).toLowerCase()}`;
}

/**
 * Computes the lowercase 64-char SHA-256 hex hash of the exact UTF-8 string.
 * Verfi buyer claim/search hashes do NOT lowercase/trim email or normalize phone formatting.
 */
export async function hashPiiExact(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Web Crypto API (crypto.subtle) is required to compute SHA-256 hashes (Node 18+ or modern browser).");
  }
  const digest = await subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function generateIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export class VerfiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: string;
  readonly body: unknown;

  constructor(status: number, code: string, message: string, body: unknown, details?: string) {
    super(message);
    this.name = "VerfiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.body = body;
  }
}

export class VerfiClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: VerfiClientOptions) {
    if (!options.apiKey || !options.apiKey.trim()) {
      throw new Error("Verfi secret apiKey (sk_...) is required");
    }
    this.apiKey = options.apiKey.trim();
    this.baseUrl = (options.baseUrl || VERFI_API_BASE_URL).replace(/\/+$/, "");
    this.fetchImpl = options.fetch || globalThis.fetch;
    if (typeof this.fetchImpl !== "function") {
      throw new Error("No fetch implementation available. Pass options.fetch or run on Node 18+.");
    }
  }

  private async request<T>(
    method: string,
    path: string,
    options: { body?: Record<string, unknown>; headers?: Record<string, string> } = {}
  ): Promise<T> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      Accept: "application/json",
      ...options.headers,
    };
    let bodyStr: string | undefined;
    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
      bodyStr = JSON.stringify(options.body);
    }

    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: bodyStr,
    });

    const text = await res.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = { raw: text };
      }
    }

    if (!res.ok) {
      const errObj = (parsed && typeof parsed === "object" ? parsed : {}) as Record<string, unknown>;
      const code = typeof errObj.error === "string" ? errObj.error : `http_${res.status}`;
      const details = typeof errObj.details === "string" ? errObj.details : undefined;
      const message = details ? `${code}: ${details}` : `Verfi API error (${res.status}): ${code}`;
      throw new VerfiError(res.status, code, message, parsed, details);
    }

    return parsed as T;
  }

  /**
   * Single-call claim & verification (`POST /sessions/{verfiID}/claim`, requires `sessions:claim`).
   * Automatically attaches `Idempotency-Key` if not supplied; pass a persisted UUID for safe retries.
   */
  async claimSession(
    verfiIdOrUrl: string,
    options: ClaimSessionOptions = {}
  ): Promise<ClaimSessionResponse> {
    const verfiID = extractVerfiId(verfiIdOrUrl);
    const { idempotencyKey, ...body } = options;
    if (idempotencyKey !== undefined && !IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey)) {
      throw new Error(
        `Invalid idempotencyKey "${idempotencyKey}". Must be 16–128 characters matching /^[A-Za-z0-9_-]+$/ (for example, a UUID or "claim-${verfiID}-..."). Omit idempotencyKey to auto-generate a UUID.`
      );
    }
    const key = idempotencyKey || generateIdempotencyKey();
    return this.request<ClaimSessionResponse>("POST", `/sessions/${encodeURIComponent(verfiID)}/claim`, {
      headers: { "Idempotency-Key": key },
      body,
    });
  }

  /**
   * Retrieves machine-readable consent proof (`GET /sessions/{verfiID}/proof`, requires `sessions:proof`).
   * Web sessions (claimed or unclaimed within 30-day retention) also include a 24-hour tokenized `data.proof_url`.
   * Native Instant Form submissions require an active claim and do not include `proof_url`.
   */
  async getProof(verfiIdOrUrl: string): Promise<GetProofResponse> {
    const verfiID = extractVerfiId(verfiIdOrUrl);
    return this.request<GetProofResponse>("GET", `/sessions/${encodeURIComponent(verfiID)}/proof`);
  }

  /**
   * Diagnostic lookup and optional PII hash check (`GET /sessions/{verfiID}`, requires `sessions:search`).
   */
  async searchSession(
    verfiIdOrUrl: string,
    options: SearchSessionOptions = {}
  ): Promise<SearchSessionResponse> {
    const verfiID = extractVerfiId(verfiIdOrUrl);
    const params = new URLSearchParams();
    if (options.emailHash) params.set("email", options.emailHash);
    if (options.phoneHash) params.set("phone", options.phoneHash);
    const qs = params.toString();
    return this.request<SearchSessionResponse>(
      "GET",
      `/sessions/${encodeURIComponent(verfiID)}${qs ? `?${qs}` : ""}`
    );
  }

  /**
   * Read-only claimability & recording check (`GET /sessions/{verfiID}/claim-status`, requires `sessions:search`).
   */
  async getClaimStatus(verfiIdOrUrl: string): Promise<ClaimStatusResponse> {
    const verfiID = extractVerfiId(verfiIdOrUrl);
    return this.request<ClaimStatusResponse>("GET", `/sessions/${encodeURIComponent(verfiID)}/claim-status`);
  }

  /**
   * Lists the tenant's claimed (or released) sessions (`GET /sessions`).
   */
  async listSessions(options: ListSessionsOptions = {}): Promise<ListSessionsResponse> {
    const params = new URLSearchParams();
    if (options.page !== undefined) params.set("page", String(options.page));
    if (options.limit !== undefined) params.set("limit", String(options.limit));
    if (options.status) params.set("status", options.status);
    const qs = params.toString();
    return this.request<ListSessionsResponse>("GET", `/sessions${qs ? `?${qs}` : ""}`);
  }

  /**
   * Updates retention expiration on a claimed session (`PUT /sessions/{verfiID}/expiration`, requires `sessions:expiration`).
   */
  async updateExpiration(verfiIdOrUrl: string, expirationDate: string): Promise<GenericApiResponse> {
    const verfiID = extractVerfiId(verfiIdOrUrl);
    return this.request<GenericApiResponse>("PUT", `/sessions/${encodeURIComponent(verfiID)}/expiration`, {
      body: { expirationDate },
    });
  }

  /**
   * Releases this tenant's active claim (`POST /sessions/{verfiID}/unclaim`, requires `sessions:unclaim`).
   */
  async unclaimSession(verfiIdOrUrl: string): Promise<GenericApiResponse> {
    const verfiID = extractVerfiId(verfiIdOrUrl);
    return this.request<GenericApiResponse>("POST", `/sessions/${encodeURIComponent(verfiID)}/unclaim`);
  }
}
