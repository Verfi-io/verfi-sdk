import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import {
  VERFI_API_BASE_URL,
  VerfiClient,
  VerfiError,
  extractVerfiId,
  getVerfiProof,
  getVerfiScriptUrl,
  getVerfiState,
  hashPiiExact,
  isWebProof,
  saveVerfiSession,
} from "../dist/esm/index.js";

test("getVerfiScriptUrl encodes v2 CDN script URL with params", () => {
  const url = getVerfiScriptUrl({
    apiKey: "pk_test_123+abc",
    field: "verfiProof",
    verticals: ["auto_insurance", "home_insurance"],
    claimMode: "exclusive",
    debug: true,
  });
  const parsed = new URL(url);
  assert.equal(parsed.origin + parsed.pathname, "https://sdk.verfi.io/v2/index.min.js");
  assert.equal(parsed.searchParams.get("apiKey"), "pk_test_123+abc");
  assert.equal(parsed.searchParams.get("field"), "verfiProof");
  assert.equal(parsed.searchParams.get("verticals"), "auto_insurance,home_insurance");
  assert.equal(parsed.searchParams.get("claimMode"), "exclusive");
  assert.equal(parsed.searchParams.get("debug"), "true");
});

test("extractVerfiId parses raw IDs and proof URLs", () => {
  assert.equal(extractVerfiId("VF-4AF0A15A"), "VF-4af0a15a");
  assert.equal(extractVerfiId("https://proof.verfi.io/VF-4af0a15a?token=abc"), "VF-4af0a15a");
  assert.throws(() => extractVerfiId("not-an-id"), /Invalid Verfi ID/);
});

test("hashPiiExact computes lowercase SHA-256 of exact UTF-8 string without normalizing", async () => {
  const exact = await hashPiiExact("Jane@Example.com");
  const lower = await hashPiiExact("jane@example.com");
  assert.equal(exact.length, 64);
  assert.match(exact, /^[a-f0-9]{64}$/);
  assert.notEqual(exact, lower);
});

test("browser helpers are SSR-safe when window is undefined", async () => {
  assert.equal(getVerfiProof(), null);
  assert.equal(getVerfiState(), null);
  await saveVerfiSession();
});

test("VerfiClient sends Bearer auth, Idempotency-Key, and claim gates", async () => {
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url, init });
    return new Response(
      JSON.stringify({
        success: true,
        data: { verfiID: "VF-4af0a15a", status: "claimed", expirationDate: "2030-01-01T00:00:00Z" },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  const client = new VerfiClient({ apiKey: "sk_test_secret", fetch: mockFetch });
  const res = await client.claimSession("https://proof.verfi.io/VF-4af0a15a", {
    idempotencyKey: "11111111-2222-3333-4444-555555555555",
    requirePII: ["email"],
    emailHash: "a".repeat(64),
    requireRecording: true,
    minQualityScore: 50,
  });

  assert.equal(res.success, true);
  assert.equal(res.data.status, "claimed");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `${VERFI_API_BASE_URL}/sessions/VF-4af0a15a/claim`);
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].init.headers.Authorization, "Bearer sk_test_secret");
  assert.equal(calls[0].init.headers["Idempotency-Key"], "11111111-2222-3333-4444-555555555555");
  const body = JSON.parse(calls[0].init.body);
  assert.deepEqual(body.requirePII, ["email"]);
  assert.equal(body.minQualityScore, 50);
  assert.equal("idempotencyKey" in body, false);
});

test("VerfiClient getProof, searchSession, and error handling work", async () => {
  const mockFetch = async (url) => {
    if (url.endsWith("/proof")) {
      return new Response(
        JSON.stringify({ success: true, data: { verfiID: "VF-4af0a15a", proof_url: "https://proof.verfi.io/VF-4af0a15a?token=tok" } }),
        { status: 200 }
      );
    }
    return new Response(JSON.stringify({ error: "pii_mismatch", details: "Email hash did not match" }), { status: 409 });
  };

  const client = new VerfiClient({ apiKey: "sk_test_secret", fetch: mockFetch });
  const proof = await client.getProof("VF-4af0a15a");
  assert.equal(proof.data.proof_url, "https://proof.verfi.io/VF-4af0a15a?token=tok");

  await assert.rejects(
    () => client.claimSession("VF-4af0a15a", { requirePII: ["email"], emailHash: "b".repeat(64) }),
    (err) => err instanceof VerfiError && err.status === 409 && err.code === "pii_mismatch"
  );
});

test("CJS bundle loads cleanly via require()", () => {
  const require = createRequire(import.meta.url);
  const cjs = require("../dist/cjs/index.cjs");
  assert.equal(typeof cjs.VerfiClient, "function");
  assert.equal(typeof cjs.getVerfiScriptUrl, "function");
  assert.equal(typeof cjs.hashPiiExact, "function");
  assert.equal(typeof cjs.isWebProof, "function");
});

test("isWebProof distinguishes web proofs from native proofs", () => {
  assert.equal(isWebProof({ verfiID: "VF-4af0a15a", proof_url: "https://proof.verfi.io/VF-4af0a15a?token=t" }), true);
  assert.equal(isWebProof({ verfiID: "VF-4af0a15a", evidenceType: "native_submission", source: "meta", hasRecording: false }), false);
});

test("claimSession rejects invalid or too-short idempotencyKey before network call", async () => {
  let called = false;
  const client = new VerfiClient({
    apiKey: "sk_test_secret",
    fetch: async () => {
      called = true;
      return new Response("{}", { status: 200 });
    },
  });
  await assert.rejects(
    () => client.claimSession("VF-4af0a15a", { idempotencyKey: "VF-4af0a15a" }),
    /Invalid idempotencyKey.*16–128/
  );
  assert.equal(called, false);
});
