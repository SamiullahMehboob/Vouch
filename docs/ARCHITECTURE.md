# Delegation Ledger — Architecture

> **Core Principle**: Blockchain is used for delegation records, revocation status, usage audit log, limit/expiry/window enforcement, sub-delegation links, and witness attestations. Personal details stay off-chain, encrypted (AES-256-GCM), with only a hash on-chain.

## 1. System Overview

```mermaid
flowchart LR
  U[Grantor / Delegate / Co-Signer / Guardian] -->|EIP-712 Sig or Direct Tx| FE[Next.js Frontend]
  FE -->|REST / SSE| BE[Express Backend + Relayer + Indexer]
  BE -->|Encrypted Details| DB[(SQLite Vault & Cache)]
  BE -->|Tx / eth_getLogs| SC[DelegationRegistry.sol]
  IND[Industry Verifiers / Mock Adapters] -->|"@dl/sdk"| BE
  AGT[AI-Agent Demo] -->|"@dl/sdk + EIP-712"| BE
```

## 2. Delegation Lifecycle

```mermaid
stateDiagram-v2
  [*] --> PENDING_APPROVAL : coSigner != 0
  [*] --> PENDING_TRIGGER : triggerOracle != 0
  [*] --> ACTIVE : validFrom <= now < validUntil
  PENDING_APPROVAL --> ACTIVE : coSigner calls approve(id)
  PENDING_TRIGGER --> ACTIVE : oracle calls fireTrigger(id)
  ACTIVE --> CONSUMED : maxUses or totalLimit reached
  ACTIVE --> EXPIRED : now >= validUntil
  ACTIVE --> REVOKED : grantor or guardian revokes
  PENDING_APPROVAL --> REVOKED : grantor or guardian revokes
  PENDING_TRIGGER --> REVOKED : grantor or guardian revokes
```

## 3. Challenge-Response Verification Sequence

```mermaid
sequenceDiagram
  participant V as Verifier / Kiosk (@dl/sdk)
  participant B as Backend API
  participant D as Delegate Wallet
  participant C as DelegationRegistry.sol

  V->>B: POST /api/challenge {delegationId, scopeId, amount, refHash}
  B-->>V: {challengeId, nonce, expiresAt (2m), typedData}
  V->>D: Display Challenge QR
  D->>D: Review exact amount/ref & sign EIP-712 Challenge
  D->>B: POST /api/challenge/:id/respond {signature}
  B-->>V: SSE event: status=RESPONDED
  V->>B: POST /api/verify {challengeId}
  B->>C: verify(id, delegate, scopeId, amount, refHash, proof)
  C-->>B: (valid, reasonCode)
  B-->>V: {valid, reasonCode, minimalDisclosure}
  V->>B: POST /api/use {challengeId, usageRef}
  B->>C: recordUse(...) or logDenied(...)
```

## 4. Lazy Cascade Revocation (Sub-Delegation Chain)

```mermaid
flowchart TD
  R["#1 Root Parent (Revoked)"] -->|parentId=1| C["#2 Child -> verify() returns PARENT_INVALID"]
  C -->|parentId=2| G["#3 Grandchild -> verify() returns PARENT_INVALID"]
```

## 5. On-Chain vs Off-Chain Data Split

| Data / Responsibility | On-Chain (`DelegationRegistry.sol`) | Off-Chain (SQLite + Frontend) |
|---|---|---|
| Delegation graph & rules | Yes (`delegations`, `rules`) | Indexed cache (`delegations_cache`) |
| Numeric limits & rolling periods | Enforced in `verify` & `recordUse` | Form inputs & templates |
| Revocation & lazy cascade | `revoked` flag + ancestor walk | Instant SSE alerts |
| Personal details & notes | Hash only (`detailsHash`) | AES-256-GCM encrypted (`delegation_secrets`) |
| Allowlist references | Merkle root (`allowlistRoot`) | Reference strings + proof builder |
| Real-world execution | Not observable by EVM | Verifiers via `@dl/sdk` |
