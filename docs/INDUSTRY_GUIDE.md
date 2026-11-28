# Industry Integration Guide

One core contract (`DelegationRegistry.sol`) serves every industry. New verticals never redeploy the registry — they only **register a scope**, **add a template**, and **plug in `@dl/sdk`**.

## 3-Step Onboarding
1. **Register a Scope** (`SCOPE_ADMIN_ROLE`): `registerScope("RENTAL_KEY_HANDOVER", false, false, false)`.
2. **Add a Template** (`shared/templates.json`): Define default validity, time window, and bilingual EN/UR labels.
3. **Write a Thin Adapter** (`@dl/sdk`): Issue challenge, wait for delegate proof, verify, and record use.

## Worked Example: "Rental Key Handover" (< 50 Lines)

```ts
import { DelegationLedgerClient, scopeIdFromName } from "@dl/sdk";

export async function handoverRentalKey(
  apiUrl: string,
  delegationId: number,
  unitCode: string
) {
  const sdk = new DelegationLedgerClient({ baseUrl: apiUrl });

  // 1. Issue 2-minute live challenge for RENTAL_KEY_HANDOVER
  const ch = await sdk.createChallenge({
    delegationId,
    scopeId: scopeIdFromName("RENTAL_KEY_HANDOVER"),
    reference: unitCode,
    verifierLabel: "Building Concierge Desk",
  });

  // 2. Wait for guest/agent to sign EIP-712 Challenge in wallet
  await sdk.waitForProof(ch.challengeId, { timeoutMs: 120_000 });

  // 3. Verify on-chain rules (window, expiry, allowlist, revocation)
  const check = await sdk.verify(ch.challengeId);
  if (!check.valid) {
    return { allowed: false, reason: check.reasonText, code: check.reasonCode };
  }

  // 4. Record handover on-chain & release physical/smart key
  const receipt = await sdk.recordUse(ch.challengeId, `KEY-${unitCode}`);
  return { allowed: true, txHash: receipt.txHash };
}
```
