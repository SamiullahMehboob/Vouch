# Delegation Ledger — Backend API Reference

Base URL: `http://127.0.0.1:3001/api` (configured via `NEXT_PUBLIC_API_URL`).
All errors return JSON: `{ "error": { "code": string, "message": string, ... } }`.

## System & Config
- `GET /api/health` — Returns `{ status, network, chainId, contractAddress, readOnlyMode, capabilities, lastIndexedBlock }`.
- `GET /api/config` — Returns `{ chainId, network, address, deployBlock, readOnlyMode, capabilities, scopes, reasonCodes, statuses, eip712, challengeEip712, offlineEip712 }`.
- `GET /api/templates` — Returns industry templates with English + Urdu sample summaries.

## Auth (EIP-191)
- `POST /api/auth/nonce` — `{ address }` -> `{ address, nonce, message, expiresAt }`.
- `POST /api/auth/login` — `{ address, signature }` -> `{ token, expiresIn, address, isAdmin }`.

## Gasless Relayer & Demo Funding
- `GET /api/nonce/:address` — Reads on-chain `nonces(address)`.
- `POST /api/relay/create` — Verifies canonical `detailsHash` + Merkle `allowlistRoot`, simulates `createDelegationWithSig`, submits tx, encrypts `details` + `allowlistRefs` (AES-256-GCM), returns `{ delegationId, txHash }`.
- `POST /api/relay/revoke` — Simulates & submits `revokeWithSig`, returns `{ delegationId, txHash }`.
- `POST /api/demo/fund` — Active only when `DEMO_FUNDING=true`; funds addresses marked `is_demo_persona=1`.

## Challenge-Response Verification
- `POST /api/challenge` — `{ delegationId, scopeId, amount, refHash?, verifierLabel, location? }` -> `{ challengeId, nonce, expiresAt, typedData }` (2-minute TTL).
- `POST /api/challenge/:id/respond` — `{ signature }` (EIP-712 `Challenge` signed by `delegation.delegate`).
- `GET /api/challenge/:id` — Returns challenge state including `nonce`, `status`, `expiresAt`.
- `GET /api/challenge/:id/stream` — SSE stream emitting `status` updates.
- `POST /api/verify` — `{ challengeId, amount?, refHash?, scopeId? }` -> `{ valid, reasonCode, reasonText, minimalDisclosure }`.
- `POST /api/use` — `{ challengeId, usageRef, location? }` -> atomically consumes challenge, calls `recordUse` (or `logDenied` on failure).

## Delegations, Graph, Activity, Stats & Disputes
- `GET /api/delegations?grantor=&delegate=&status=&guardian=` — Public delegation list.
- `GET /api/delegations/:id` — Public metadata; includes decrypted `details` if JWT belongs to `grantor`, `delegate`, `coSigner`, or `guardian`.
- `GET /api/delegations/:id/details` — Strictly requires JWT of authorized party (`403` otherwise).
- `GET /api/delegations/:id/chain` — Leaf-to-root ancestor chain.
- `GET /api/delegations/:id/witnesses` — `WitnessAttested` events.
- `GET /api/activity?delegationId=` — Indexed contract events.
- `GET /api/stats` — `{ totalDelegations, activeDelegations, revokedDelegations, consumedDelegations, totalUses, totalDenials, totalDisputes, totalWitnesses, openAnomalies, byScope, byStatus, byDay }`.
- `POST /api/disputes` — Returns encoded `flagDispute(id, usageRef)` calldata for direct wallet submission.

## Identities, Oracle, Anomalies, Notifications, Export & Offline
- `POST /api/identities` (Admin JWT) / `GET /api/identities` / `GET /api/identities/:address`
- `POST /api/oracle/trigger` (Admin JWT) — Calls `fireTrigger(delegationId)`.
- `GET /api/anomalies` — Lists detected anomaly alerts.
- `GET /api/notifications` (JWT) / `GET /api/events` (JWT SSE stream)
- `GET /api/export/:id?format=json|pdf` — Signed deterministic audit bundle or PDF with QR.
- `GET /api/revocation-snapshot` & `POST /api/offline/verify-proof` — Offline verification (max 600s TTL).
