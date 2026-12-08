# @verfi/sdk

Official TypeScript SDK for [Verfi](https://verfi.io) — browser consent capture helpers (`window.Verfi` types + script URL builder) and a zero-dependency Tenant REST API client for TCPA consent verification.

## Install

```bash
npm install @verfi/sdk
```

Requires Node.js 18+ (server) or any modern browser (client). Zero runtime dependencies.

## 1. Browser capture (Forms & React / Next.js)

Load the Verfi v2 script tag with your public key (`pk_...`). On form submit, the SDK runs a capture-phase `submit` listener before React `onSubmit` handlers and injects a hidden `verfiProof` input containing `https://proof.verfi.io/VF-xxxxxxxx`.

```tsx
import { getVerfiScriptUrl, getVerfiProof, saveVerfiSession } from "@verfi/sdk/browser";

// Include in your layout/head:
const scriptSrc = getVerfiScriptUrl({
  apiKey: process.env.NEXT_PUBLIC_VERFI_PUBLIC_KEY!,
  verticals: "auto_insurance",
  claimMode: "multi",
});

// In a React/Next.js submit handler:
async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
  e.preventDefault();
  const formData = new FormData(e.currentTarget);
  const verfiProof = String(formData.get("verfiProof") || getVerfiProof() || "");

  // Flush the recording upload before your backend immediately calls POST /claim
  await saveVerfiSession();

  await fetch("/api/leads", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: formData.get("email"),
      phone: formData.get("phone"),
      verfiProof,
    }),
  });
}
```

## 2. Server-side claim & proof retrieval (Buyers & First-Party Publishers)

Use your secret tenant key (`sk_...`, never exposed to the browser) to verify, claim (3-year default retention, configurable up to 5 years), and retrieve structured proof + a 24-hour tokenized shareable `proof_url` for web sessions.

```ts
import { VerfiClient, hashPiiExact, isWebProof } from "@verfi/sdk";

const verfi = new VerfiClient({
  apiKey: process.env.VERFI_API_KEY!, // sk_...
  // For staging: baseUrl: "https://api.staging.verfi.io/api/tenant/v1"
});

// Single-call claim with fail-fast gates (no charge on 404/409 rejection)
const [emailHash, phoneHash] = await Promise.all([
  hashPiiExact(lead.email),
  hashPiiExact(lead.phone),
]);

const claim = await verfi.claimSession(lead.verfiProof, {
  idempotencyKey: lead.id, // 16-128 chars (UUID recommended); reuse on timeout retries
  requirePII: ["email", "phone"],
  emailHash,
  phoneHash,
  requireRecording: true,
});

// Retrieve machine-readable proof + 24h tokenized share link (requires sessions:proof scope)
const proof = await verfi.getProof(lead.verfiProof);
if (isWebProof(proof.data)) {
  console.log("Shareable proof URL:", proof.data.proof_url);
}
```

## API Reference & Docs

- **Integration Guide:** https://verfi.io/docs/integration-guide
- **Buyer / Agent Contract:** https://verfi.io/docs/agent-integration.md
- **OpenAPI Spec:** https://api.verfi.io/.well-known/openapi.json
- **MCP Server:** `@verfi/mcp-server`
