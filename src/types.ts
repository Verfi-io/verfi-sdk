export type ClaimMode = "multi" | "exclusive";
export type PiiField = "email" | "phone";

export interface VerfiBrowserState {
  verfiID: string | null;
  proofUrl: string | null;
  isRecording: boolean;
  eventCount: number;
  formSubmitted: boolean;
  authorizationState: string;
}

export interface VerfiBrowserApi {
  /** Returns the full proof URL (https://proof.verfi.io/VF-xxxxxxxx) or null before authorization. */
  getID(): string | null;
  /** Returns the current SDK recording and authorization state. */
  getState(): VerfiBrowserState;
  /** Flushes the current recording and PII hashes to Verfi. Await before an immediate server claim. */
  save(): Promise<unknown>;
  /** Stops recording the current session. */
  stopRecording(): void;
  /** Returns captured interaction events in memory. */
  getEvents(): unknown[];
  /** Looks up a recording by ID (debugging helper). */
  getRecordingById?(id: string): unknown;
}

export interface VerfiRecordingErrorDetail {
  code: string;
}

export type VerfiRecordingErrorEvent = CustomEvent<VerfiRecordingErrorDetail>;

export interface VerfiScriptOptions {
  /** Public publishable key (`pk_...`). */
  apiKey: string;
  /** Hidden input name injected on form submit (default: `verfiProof`). */
  field?: string;
  /** Declared vertical(s), e.g. `auto_insurance` or `["auto_insurance", "home_insurance"]`. */
  verticals?: string | string[];
  /** Immutable publisher claim mode (`"multi"` default, or `"exclusive"`). */
  claimMode?: ClaimMode;
  /** Enable SDK debug logging. */
  debug?: boolean;
  /** Override CDN script base URL (default: `https://sdk.verfi.io/v2/index.min.js`). */
  scriptBaseUrl?: string;
}

declare global {
  interface Window {
    Verfi?: VerfiBrowserApi;
  }
}

export interface VerfiClientOptions {
  /** Tenant secret API key (`sk_...`). Never expose in browser code. */
  apiKey: string;
  /** Tenant API base URL (default: `https://api.verfi.io/tenant/v1`). */
  baseUrl?: string;
  /** Optional custom `fetch` implementation (defaults to global `fetch`). */
  fetch?: typeof fetch;
}

export interface ClaimSessionOptions {
  /** Stable 16–128 char idempotency key (UUID recommended). Auto-generated if omitted. */
  idempotencyKey?: string;
  /** Custom expiration ISO-8601 date (3-year default, up to 5 years from claim). */
  expirationDate?: string;
  /** Require exact SHA-256 PII matches against captured email, phone, or both. */
  requirePII?: PiiField[];
  /** Lowercase 64-char SHA-256 hex of exact SDK-captured UTF-8 email (no normalization). */
  emailHash?: string;
  /** Lowercase 64-char SHA-256 hex of exact SDK-captured UTF-8 phone (no normalization). */
  phoneHash?: string;
  /** Require the publisher's immutable claim mode (`"exclusive"` or `"multi"`). */
  requireClaimMode?: ClaimMode;
  /** Require a genuine interactive session recording (not empty/blocked). */
  requireRecording?: boolean;
  /** Require declared vertical overlap. */
  requireVerticals?: string[];
  /** Require heuristic content-verification score (0–1). */
  requireVerifiedScore?: number;
  /** Require behavioral human-confidence score (0–100). */
  minQualityScore?: number;
  /** Require at least one calling brand/DBA to appear visibly inline in the TCPA disclosure. */
  requireDisclosedEntity?: string | string[];
  /** Reject any disclosure containing a hyperlinked marketing-partners list. */
  rejectPartnerLinks?: boolean;
}

export interface ClaimSessionData {
  verfiID: string;
  claimId?: string;
  status: string;
  tenantId?: string;
  claimedAt?: string;
  expirationDate?: string;
  disclosureMatch?: {
    authorizedBrand: string;
    matchType: "inline_exact" | "inline_legal_suffix";
    hasPartnerLink: boolean;
    excerpt?: string;
  };
  [key: string]: unknown;
}

export interface ClaimSessionResponse {
  success: true;
  data: ClaimSessionData;
}

export interface ClaimStatusData {
  verfiID: string;
  claimMode: ClaimMode;
  claimable: boolean;
  recordingStatus: "valid" | "insufficient" | "empty";
  hasValidRecording: boolean;
  claimedAt?: string | null;
}

export interface ClaimStatusResponse {
  success: true;
  data: ClaimStatusData;
}

export interface SearchSessionOptions {
  /** Lowercase 64-char SHA-256 hex of exact SDK-captured UTF-8 email. */
  emailHash?: string;
  /** Lowercase 64-char SHA-256 hex of exact SDK-captured UTF-8 phone. */
  phoneHash?: string;
}

export interface SearchSessionData {
  verfiID: string;
  found: boolean;
  status?: string;
  claimMode?: ClaimMode;
  claim?: { status: string; [key: string]: unknown } | null;
  verification?: {
    emailMatch: boolean | null;
    phoneMatch: boolean | null;
  };
  [key: string]: unknown;
}

export interface SearchSessionResponse {
  success: true;
  data: SearchSessionData;
}

export interface DisclosureLink {
  text: string;
  href: string;
}

export interface ProofData {
  verfiID: string;
  status: "recorded" | "claimed" | "unclaimed" | "expired";
  consent: {
    given: boolean;
    language: string | null;
    tcpa_compliant: boolean;
    one_to_one: boolean;
    has_partner_link: boolean;
    partner_links: DisclosureLink[];
    disclosure_source: string;
    disclosure_visible: boolean | null;
    disclosure_verified_against_dom: boolean;
    disclosure_checkbox?: {
      present: boolean;
      checked: boolean;
      preChecked: boolean;
    } | null;
  };
  session: {
    created_at: string;
    duration_ms: number | null;
    page_url: string | null;
    referrer: string | null;
  };
  interactions: {
    total_events: number;
    mouse_movements: number;
    clicks: number;
    scroll_events: number;
    form_interactions: number;
    keystroke_count: number;
    time_to_first_interaction_ms: number | null;
    time_to_submit_ms: number | null;
  };
  form_data: {
    fields_filled: string[];
    checkboxes_checked: number;
    consent_checkbox_interacted: boolean;
  };
  device: {
    ip_hash: string | null;
    user_agent: string;
    screen_resolution: string | null;
    platform: string | null;
    timezone: string | null;
  };
  geo: {
    lat: number;
    lon: number;
    city: string | null;
    country: string | null;
  } | null;
  pii_binding: {
    method: "hash" | "none";
    fields_bound: string[];
    hash: string | null;
  };
  quality_signals: {
    score: number;
    risk_level: "high_risk" | "elevated" | "normal" | "high_confidence_human";
    computed_at: string;
    model_version: string;
    contributors: Array<{
      signal: string;
      value: number;
      weight: number;
      contribution: number;
    }>;
  };
  proof_url: string;
  verification: {
    integrity: string;
    tamper_detected: boolean;
  };
}

export interface NativeProofData {
  verfiID: string;
  evidenceType: "native_submission";
  source: "meta" | "tiktok";
  hasRecording: false;
  /** Native Instant Form proofs do not return a shareable web proof URL. */
  proof_url?: never;
  status?: string;
  createdAt?: string;
  claimedAt?: string;
  disclosures?: unknown;
  limitations?: unknown;
}

export interface GetProofResponse {
  success: true;
  data: ProofData | NativeProofData;
}

export interface ListSessionsOptions {
  page?: number;
  limit?: number;
  status?: "claimed" | "unclaimed";
}

export interface ListSessionsResponse {
  success: true;
  data: {
    sessions: Array<Record<string, unknown>>;
    pagination: {
      currentPage: number;
      totalPages: number;
      totalCount: number;
      limit: number;
      hasNextPage: boolean;
      hasPrevPage: boolean;
    };
  };
}

export interface GenericApiResponse {
  success: true;
  data: Record<string, unknown>;
}
