# `@dl/sdk` — Delegation Ledger Verifier SDK

Typed TypeScript/Node client for integrating any industry verifier (courier, bank mock, clinic, smart lock, government desk, AI vendor) with Delegation Ledger.

## Quick Integration (10 Lines — Node / TypeScript)

```ts
import { DelegationLedgerClient, scopeIdFromName } from "@dl/sdk";

const dl = new DelegationLedgerClient({ baseUrl: "http://127.0.0.1:3001" });
const ch = await dl.createChallenge({
  delegationId: 1,
  scopeId: scopeIdFromName("COLLECT_PARCEL"),
  reference: "TRACK-PK-1001",
  verifierLabel: "Depot Counter #1",
});
await dl.waitForProof(ch.challengeId);
const check = await dl.verify(ch.challengeId);
if (check.valid) await dl.recordUse(ch.challengeId, "TRACK-PK-1001");
```

## Plain `curl` Examples (Any Language)

```bash
# 1. Create a 2-minute challenge
curl -X POST http://127.0.0.1:3001/api/challenge \
  -H "Content-Type: application/json" \
  -d '{"delegationId":1,"scopeId":"0x...","amount":"0","verifierLabel":"Desk #1"}'

# 2. Verify after delegate signs
curl -X POST http://127.0.0.1:3001/api/verify \
  -H "Content-Type: application/json" \
  -d '{"challengeId":"<uuid>"}'

# 3. Record usage on-chain (or logDenied automatically if invalid)
curl -X POST http://127.0.0.1:3001/api/use \
  -H "Content-Type: application/json" \
  -d '{"challengeId":"<uuid>","usageRef":"TRACK-PK-1001"}'
```
