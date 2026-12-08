export {
  VERFI_SDK_SCRIPT_URL,
  getVerfiBrowserApi,
  getVerfiProof,
  getVerfiScriptUrl,
  getVerfiState,
  onVerfiRecordingError,
  saveVerfiSession,
} from "./browser.js";

export {
  VERFI_API_BASE_URL,
  VERFI_STAGING_API_BASE_URL,
  VerfiClient,
  VerfiError,
  extractVerfiId,
  hashPiiExact,
  isWebProof,
} from "./client.js";

export type * from "./types.js";
