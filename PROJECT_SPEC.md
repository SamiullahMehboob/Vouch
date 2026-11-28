# Delegation Ledger — Project Specification (Single Source of Truth)

> **Phase 1 Scope**: Core smart contract (`DelegationRegistry.sol`), local Hardhat test suite, coverage & gas reporting, `@dl/shared` artifacts/helpers, and local + Avalanche Fuji deployment configuration.

---

## 1. Problem Statement

People and organizations routinely delegate narrow authority to others—letting a courier collect a parcel, a family member approve a limited medical or banking step, a guest unlock a smart-home door on weekend mornings, a representative pick up a passport at a consulate, or an AI agent execute capped purchases. Today, these authorizations rely on informal messages, static PDFs, or over-privileged shared credentials that cannot be instantaneously revoked, cryptographically scoped, time-windowed, or independently audited.

**Delegation Ledger** provides a **revocable, scoped, auditable authority-delegation platform**: *who may act on whose behalf, for what scope, up to what numeric limit, under what rules, and until when*.

**Non-Financial Nature**: Delegation Ledger is **not** a finance product. Limits (`limitPerUse`, `totalLimit`, `periodLimit`) are plain unsigned integers (`uint256`) that the contract compares against reported usage amounts. No tokens, native currency transfers, or payments move through the contract.

---

## 2. Core Architectural Principle & On-Chain vs Off-Chain Split

> **Blockchain is used for: delegation records, revocation status, usage audit log, limit/expiry/window enforcement, sub-delegation links, witness attestations. Personal details stay off-chain, encrypted, with only a hash on-chain.**

### Architecture Overview

```
Grantor / Co-Signer / Guardian / Witness
   │ (Direct TX or EIP-712 off-chain signature via Relayer)
   ▼
DelegationRegistry.sol (Avalanche Fuji C-Chain / Local Hardhat)
   ▲ (verify / recordUse / logDenied)
   │
Industry Verifier Services  ◄──►  Off-Chain Encrypted Vault (PII / notes / docs)
```

### On-Chain vs Off-Chain Table

| Data / Responsibility | Stored / Executed On-Chain | Stored / Executed Off-Chain |
|---|---|---|
| Delegation graph (grantor, delegate, parentId, scopeId) | Yes (`Delegation` struct) | Cached/indexed for UI queries |
| Numeric limits (`limitPerUse`, `totalLimit`, `periodLimit`, `maxUses`) | Yes (enforced in `verify` & `recordUse`) | Form inputs / industry templates |
| Time bounds & rolling windows (`validFrom`, `validUntil`, `allowedDaysMask`, `startMinute`, `endMinute`, `utcOffsetMinutes`) | Yes (enforced on `block.timestamp`) | Human-readable timezone UI |
| Revocation & lazy cascade status | Yes (`revoked` flag + ancestor walk) | Notification alerts |
| Co-signer approval & conditional oracle trigger | Yes (`approve`, `fireTrigger`) | Approval/oracle workflow triggers |
| Guardian assignment (`guardianOf`, `wardsOf`) | Yes | Emergency recovery UX |
| Notary / consulate witness attestations (`witnessCount`, `WitnessAttested`) | Yes (on-chain event + counter + `noteHash`) | Signed attestation document text |
| Usage, denial, and dispute audit logs (`Used`, `Denied`, `Disputed`) | Yes (immutable event log + usage counters) | Searchable analytics & alerts |
| Allowlist enforcement (`allowlistRoot`) | Root (`bytes32`) + Merkle proof check | Full reference strings & Merkle tree generation (`@dl/shared`) |
| Personal details (names, ID numbers, addresses, medical/parcel metadata) | Hash only (`detailsHash`, `noteHash`, `usageRef`, `refHash`) | **Encrypted off-chain storage** |
| Real-world action execution (handing parcel, opening door, booking slot) | No (cannot be observed by EVM) | Performed by physical/API verifiers |

---

## 3. Data Model

### 3.1 Roles (`AccessControl`)

| Role | Identifier | Purpose |
|---|---|---|
| `DEFAULT_ADMIN_ROLE` | `0x00...00` | Manages roles, pauses/unpauses contract, updates `maxDuration` |
| `SCOPE_ADMIN_ROLE` | `keccak256("SCOPE_ADMIN_ROLE")` | Registers industry scopes (`registerScope`) and toggles `active` (`setScopeActive`) |
| `VERIFIER_ROLE` | `keccak256("VERIFIER_ROLE")` | Calls `recordUse` and `logDenied` on behalf of trusted off-chain verifier services |
| `WITNESS_ROLE` | `keccak256("WITNESS_ROLE")` | Calls `attestWitness` (notaries, consulates, compliance officers) |

### 3.2 Structs

#### `Scope`
```solidity
struct Scope {
    string name;
    bool requiresLimit;
    bool oneTimeUse;
    bool allowSubDelegation;
    bool active;
}
```
- `scopeId = keccak256(bytes(name))`.
- Industries only register new scopes; core registry logic is never redeployed per industry.

#### `Delegation` (IDs start at `1`)
```solidity
struct Delegation {
    address grantor;
    address delegate;
    bytes32 scopeId;
    uint256 parentId;
    uint64 createdAt;
    uint64 validFrom;
    uint64 validUntil;
    uint32 maxUses;
    uint32 usesCount;
    uint256 limitPerUse;
    uint256 totalLimit;
    uint256 usedTotal;
    bytes32 detailsHash;
    bool canSubDelegate;
    bool revoked;
    bool coSignerApproved;
    bool triggerFired;
}
```

#### `Rules` (split from `Delegation` to avoid EVM stack-too-deep)
```solidity
struct Rules {
    bytes32 allowlistRoot;
    address coSigner;
    address triggerOracle;
    uint64 periodSeconds;
    uint256 periodLimit;
    uint64 periodStart;
    uint256 usedInPeriod;
    uint8 allowedDaysMask;
    uint16 startMinute;
    uint16 endMinute;
    int16 utcOffsetMinutes;
}
```

#### `DelegationParams` (Creation input)
```solidity
struct DelegationParams {
    address delegate;
    bytes32 scopeId;
    uint256 parentId;
    uint64 validFrom;
    uint64 validUntil;
    uint32 maxUses;
    uint256 limitPerUse;
    uint256 totalLimit;
    bytes32 detailsHash;
    bool canSubDelegate;
    bytes32 allowlistRoot;
    address coSigner;
    address triggerOracle;
    uint64 periodSeconds;
    uint256 periodLimit;
    uint8 allowedDaysMask;
    uint16 startMinute;
    uint16 endMinute;
    int16 utcOffsetMinutes;
}
```

### 3.3 Enums

#### `Status`
| Value | Name | Meaning |
|---|---|---|
| `0` | `NONE` | Delegation ID does not exist (`grantor == address(0)`) |
| `1` | `PENDING_APPROVAL` | `coSigner != address(0)` and `coSignerApproved == false` |
| `2` | `PENDING_TRIGGER` | `triggerOracle != address(0)` and `triggerFired == false` |
| `3` | `ACTIVE` | Approved, triggered (if configured), within `[validFrom, validUntil)`, and not consumed |
| `4` | `NOT_STARTED` | `block.timestamp < validFrom` |
| `5` | `EXPIRED` | `block.timestamp >= validUntil` |
| `6` | `REVOKED` | Explicitly revoked by grantor or grantor's guardian |
| `7` | `CONSUMED` | `maxUses > 0 && usesCount >= maxUses` OR `totalLimit > 0 && usedTotal >= totalLimit` |

#### `ReasonCode`
| Value | Name | Meaning |
|---|---|---|
| `0` | `OK` | Verification succeeded |
| `1` | `NOT_FOUND` | Delegation ID does not exist |
| `2` | `REVOKED` | Delegation was revoked |
| `3` | `EXPIRED` | `block.timestamp >= validUntil` |
| `4` | `NOT_YET_VALID` | `block.timestamp < validFrom` |
| `5` | `PENDING_APPROVAL` | Waiting for `coSigner` to call `approve(id)` |
| `6` | `TRIGGER_NOT_FIRED` | Waiting for `triggerOracle` to call `fireTrigger(id)` |
| `7` | `WRONG_DELEGATE` | Presented delegate does not match `delegation.delegate` |
| `8` | `WRONG_SCOPE` | Presented `scopeId` does not match `delegation.scopeId` |
| `9` | `OVER_LIMIT` | `limitPerUse > 0 && amount > limitPerUse` |
| `10` | `OVER_TOTAL_LIMIT` | `totalLimit > 0 && usedTotal + amount > totalLimit` |
| `11` | `OVER_PERIOD_LIMIT` | `periodSeconds > 0 && effectiveUsedInPeriod + amount > periodLimit` |
| `12` | `CONSUMED` | Max uses reached or total limit fully exhausted |
| `13` | `OUTSIDE_TIME_WINDOW` | Local day-of-week or minute-of-day outside configured window |
| `14` | `NOT_IN_ALLOWLIST` | `allowlistRoot != 0` and Merkle proof invalid or `refHash == 0` |
| `15` | `PARENT_INVALID` | Any ancestor in parent chain (max depth 3) is invalid or lacks remaining budget |
| `16` | `PAUSED` | Contract is paused (`paused() == true`) |

---

## 4. Rule Semantics

1. **Limits**:
   - `limitPerUse`: max numeric amount per single `recordUse`. Required `> 0` when `scope.requiresLimit` is `true`. If `0` (only allowed when `!scope.requiresLimit`), per-use amount is uncapped.
   - `totalLimit`: cumulative lifetime cap across all uses; `0` = unlimited (unless parent has a non-zero `totalLimit`, which forces child `totalLimit > 0 && totalLimit <= parentRemaining`).
   - `maxUses`: `0` = unlimited unless `scope.oneTimeUse` is `true`, which forces `maxUses = 1`.
2. **Periodic Limit**:
   - Consistent configuration: `periodSeconds > 0` requires `periodLimit > 0`; `periodSeconds == 0` requires `periodLimit == 0`.
   - Rolling period: initialized with `periodStart = effectiveValidFrom`. Whenever `block.timestamp >= periodStart + periodSeconds`, `verify()` treats `effectiveUsedInPeriod = 0` without mutating storage, and the next `recordUse()` resets `periodStart = uint64(block.timestamp)` and sets `usedInPeriod = amount`.
3. **Time Window**:
   - `allowedDaysMask`: bit `0` = Sunday (`1`), bit `1` = Monday (`2`), ..., bit `6` = Saturday (`64`). Mask `0` means no time-window restriction (and requires `startMinute == 0 && endMinute == 0`). Bit `7` (`>= 128`) is rejected.
   - When `allowedDaysMask != 0`: requires `startMinute < endMinute` and `endMinute <= 1440`, and `utcOffsetMinutes` in `[-720, 840]`.
   - Local time: `localTs = block.timestamp + utcOffsetMinutes * 60`.
   - Day of week: `((localTs / 86400) + 4) % 7` (since `1970-01-01` was Thursday = `4`).
   - Minute of day: `(localTs % 86400) / 60`. Allowed when `(allowedDaysMask & (1 << dow)) != 0` and `startMinute <= minute < endMinute`.
4. **Allowlist (Merkle)**:
   - Built using OpenZeppelin `StandardMerkleTree` over `bytes32` reference hashes:
     - Off-chain reference string `ref` -> `refHash = keccak256(utf8(ref))`
     - Leaf = `keccak256(bytes.concat(keccak256(abi.encode(refHash))))`
   - `allowlistRoot == bytes32(0)` allows any reference. When non-zero, `verify` checks `refHash != bytes32(0)` and `MerkleProof.verifyCalldata(proof, allowlistRoot, leaf)`.
5. **Co-Signer & Conditional Activation**:
   - If `coSigner != address(0)`, `coSigner` must differ from both `grantor` and `delegate`, and status starts at `PENDING_APPROVAL` until `coSigner` calls `approve(id)`.
   - If `triggerOracle != address(0)`, status is `PENDING_TRIGGER` until `triggerOracle` calls `fireTrigger(id)` (emitting `TriggerFired`).
6. **Sub-Delegation (`parentId != 0`)**:
   - `grantor` must equal `parent.delegate`.
   - `parent` and all its ancestors must currently be valid (not revoked, approved, triggered, started, not expired, not consumed).
   - `parent.canSubDelegate && scope.allowSubDelegation` must be `true`.
   - `p.scopeId == parent.scopeId`.
   - `p.validFrom >= parent.validFrom` and `p.validUntil <= parent.validUntil`.
   - `p.limitPerUse <= parent.limitPerUse` (and `> 0` if `parent.limitPerUse > 0`).
   - `p.totalLimit > 0 && p.totalLimit <= (parent.totalLimit - parent.usedTotal)` when `parent.totalLimit > 0`.
   - `effectiveMaxUses > 0 && effectiveMaxUses <= (parent.maxUses - parent.usesCount)` when `parent.maxUses > 0`.
   - `p.periodLimit > 0 && p.periodLimit <= parentRules.periodLimit` (with `p.periodSeconds > 0`) when `parentRules.periodLimit > 0`.
   - `p.allowlistRoot == parentRules.allowlistRoot` when `parentRules.allowlistRoot != bytes32(0)`.
   - When `parentRules.allowedDaysMask != 0`: child must have `p.allowedDaysMask != 0`, `(p.allowedDaysMask & parentRules.allowedDaysMask) == p.allowedDaysMask`, `p.utcOffsetMinutes == parentRules.utcOffsetMinutes`, `p.startMinute >= parentRules.startMinute`, and `p.endMinute <= parentRules.endMinute`.
   - Maximum chain depth is **3** (root = depth 1, child = depth 2, grandchild = depth 3; depth 4 is rejected).
7. **Lazy Cascade Revocation & Ancestor Accounting**:
   - `revoke(id)` only marks `delegations[id].revoked = true`; it never loops over children.
   - `verify()` walks up the `parentId` chain (max depth 3) and returns `(false, ReasonCode.PARENT_INVALID)` if any ancestor is revoked, pending approval, trigger unfired, not started, expired, consumed, outside time window, or lacks per-use/total/period budget for `amount`.
   - `recordUse()` increments `usesCount`, `usedTotal`, and rolling period `usedInPeriod` on the delegation **and** every ancestor up to the root.

---

## 5. Contract Functions (`DelegationRegistry.sol`)

### Write Functions
| Function | Access | Description |
|---|---|---|
| `registerScope(string name, bool requiresLimit, bool oneTimeUse, bool allowSubDelegation)` | `SCOPE_ADMIN_ROLE` | Registers a new scope (`scopeId = keccak256(bytes(name))`) with `active = true`. |
| `setScopeActive(bytes32 scopeId, bool active)` | `SCOPE_ADMIN_ROLE` | Activates or deactivates an existing scope. |
| `createDelegation(DelegationParams p) returns (uint256 id)` | Any (`whenNotPaused`) | Creates a delegation or sub-delegation with `grantor = msg.sender`. |
| `createDelegationWithSig(DelegationParams p, address grantor, uint256 deadline, bytes sig) returns (uint256 id)` | Any (`whenNotPaused`) | Gasless relayer creation verified via EIP-712 signature and per-signer nonce. |
| `approve(uint256 id)` | `rules[id].coSigner` (`whenNotPaused`) | Marks `coSignerApproved = true` and emits `Approved`. |
| `fireTrigger(uint256 id)` | `rules[id].triggerOracle` (`whenNotPaused`) | Marks `triggerFired = true` and emits `TriggerFired`. |
| `revoke(uint256 id)` | `grantor` or `guardianOf[grantor]` | Marks `revoked = true` and emits `Revoked`. |
| `revokeWithSig(uint256 id, uint256 deadline, bytes sig)` | Relayer (signed by `grantor` or `guardianOf[grantor]`) | Gasless revocation via EIP-712 signature and per-signer nonce. |
| `setGuardian(address guardian)` | Any grantor | Assigns/clears emergency guardian and maintains `wardsOf[guardian]` via swap-pop. |
| `attestWitness(uint256 id, bytes32 noteHash)` | `WITNESS_ROLE` | Increments `witnessCount[id]` and emits `WitnessAttested`. |
| `recordUse(uint256 id, address delegate, uint256 amount, bytes32 refHash, bytes32[] proof, bytes32 usageRef)` | `VERIFIER_ROLE` (`whenNotPaused`) | Re-runs verification (reverts with `DelegationInvalid(id, reason)` if invalid), updates usage on delegation + ancestors, emits `Used`. |
| `logDenied(uint256 id, address delegate, ReasonCode reason, bytes32 usageRef)` | `VERIFIER_ROLE` | Emits `Denied` audit event when an off-chain verification check fails. |
| `flagDispute(uint256 id, bytes32 usageRef)` | `delegations[id].grantor` | Emits `Disputed` audit event for a contested usage reference. |
| `pause()` / `unpause()` | `DEFAULT_ADMIN_ROLE` | Pauses/unpauses mutating delegation/verification flows. |
| `setMaxDuration(uint256 newMaxDuration)` | `DEFAULT_ADMIN_ROLE` | Updates maximum delegation lifetime (default `365 days`). |

### View Functions
- `verify(uint256 id, address delegate, bytes32 scopeId, uint256 amount, bytes32 refHash, bytes32[] proof) view returns (bool valid, ReasonCode reason)`
  Check order: `PAUSED` -> `NOT_FOUND` -> `REVOKED` -> `PARENT_INVALID` (ancestors) -> `PENDING_APPROVAL` -> `TRIGGER_NOT_FIRED` -> `NOT_YET_VALID` -> `EXPIRED` -> `WRONG_DELEGATE` -> `WRONG_SCOPE` -> `CONSUMED` -> `OUTSIDE_TIME_WINDOW` -> `OVER_LIMIT` -> `OVER_TOTAL_LIMIT` -> `OVER_PERIOD_LIMIT` -> `NOT_IN_ALLOWLIST` -> `OK`.
- `getDelegation(uint256 id) view returns (Delegation)`
- `getRules(uint256 id) view returns (Rules)`
- `getStatus(uint256 id) view returns (Status)`
- `getChain(uint256 id) view returns (uint256[] memory)`
- `getDelegationsByGrantor(address grantor) view returns (uint256[] memory)`
- `getDelegationsByDelegate(address delegate) view returns (uint256[] memory)`
- `getScope(bytes32 scopeId) view returns (Scope)`
- `listScopeIds() view returns (bytes32[] memory)`
- `nonces(address signer) view returns (uint256)`
- `guardianOf(address grantor) view returns (address)`
- `wardsOf(address guardian) view returns (address[] memory)`
- `witnessCount(uint256 id) view returns (uint256)`

---

## 6. EIP-712 Typed Data Specification

**Domain**:
- `name`: `"DelegationRegistry"`
- `version`: `"1"`
- `chainId`: active EVM chain ID (`31337` on Hardhat, `43113` on Avalanche Fuji)
- `verifyingContract`: deployed `DelegationRegistry` address

**Type Strings**:
- `CreateDelegation`:
  `CreateDelegation(DelegationParams params,address grantor,uint256 nonce,uint256 deadline)DelegationParams(address delegate,bytes32 scopeId,uint256 parentId,uint64 validFrom,uint64 validUntil,uint32 maxUses,uint256 limitPerUse,uint256 totalLimit,bytes32 detailsHash,bool canSubDelegate,bytes32 allowlistRoot,address coSigner,address triggerOracle,uint64 periodSeconds,uint256 periodLimit,uint8 allowedDaysMask,uint16 startMinute,uint16 endMinute,int16 utcOffsetMinutes)`
- `DelegationParams`:
  `DelegationParams(address delegate,bytes32 scopeId,uint256 parentId,uint64 validFrom,uint64 validUntil,uint32 maxUses,uint256 limitPerUse,uint256 totalLimit,bytes32 detailsHash,bool canSubDelegate,bytes32 allowlistRoot,address coSigner,address triggerOracle,uint64 periodSeconds,uint256 periodLimit,uint8 allowedDaysMask,uint16 startMinute,uint16 endMinute,int16 utcOffsetMinutes)`
- `RevokeDelegation`:
  `RevokeDelegation(uint256 id,uint256 nonce,uint256 deadline)`

---

## 7. Seed Scopes & Demo Industries

### Seed Scopes

| Scope Name | `requiresLimit` | `oneTimeUse` | `allowSubDelegation` | Primary Industry / Demo |
|---|---|---|---|---|
| `COLLECT_PARCEL` | `false` | `true` | `false` | Logistics |
| `COLLECT_DOCUMENT` | `false` | `true` | `false` | Government Desk |
| `APPROVE_PAYMENT` | `true` | `false` | `true` | Banking Mock |
| `VIEW_REPORTS` | `false` | `false` | `false` | Healthcare / Banking Mock |
| `BOOK_APPOINTMENT` | `false` | `false` | `false` | Healthcare |
| `APPROVE_TREATMENT` | `false` | `false` | `false` | Healthcare (negative demo: registered, never granted) |
| `GUEST_ACCESS` | `false` | `false` | `false` | Smart-Home |
| `AI_AGENT_PURCHASE` | `true` | `false` | `false` | AI-Agent Demo |
| `RENTAL_KEY_HANDOVER` | `false` | `false` | `false` | Smart-Home / Logistics |

### Demo Industries & AI-Agent Demo

1. **Logistics (`COLLECT_PARCEL`, `RENTAL_KEY_HANDOVER`)**: Recipient delegates one-time parcel pickup at a locker/depot to a neighbor or courier, scoped to a specific tracking reference via Merkle allowlist (`allowlistRoot`) and a time window.
2. **Banking Mock (`APPROVE_PAYMENT`, `VIEW_REPORTS`)**: Account holder delegates non-financial approval authority (plain numeric limits, no funds moved) to a finance manager with `perUse`, `totalLimit`, rolling `periodLimit`, optional `coSigner` dual-control, and `allowSubDelegation` down to a project lead.
3. **Healthcare (`VIEW_REPORTS`, `BOOK_APPOINTMENT`, `APPROVE_TREATMENT`)**: Patient delegates report viewing and appointment booking to a caregiver; `APPROVE_TREATMENT` is registered on-chain but never granted in the demo to prove scope-mismatch (`WRONG_SCOPE`) denial.
4. **Smart-Home (`GUEST_ACCESS`, `RENTAL_KEY_HANDOVER`)**: Homeowner grants a housekeeper or short-term guest access restricted to specific weekdays and hours (`allowedDaysMask`, `startMinute`, `endMinute`, `utcOffsetMinutes`), optionally triggered by a check-in oracle (`triggerOracle`).
5. **Government Desk (`COLLECT_DOCUMENT`)**: Citizen authorizes a representative to collect a passport or certificate with a one-time-use delegation attested on-chain by a consulate/notary (`WITNESS_ROLE`).
6. **AI-Agent Demo (`AI_AGENT_PURCHASE`)**: User delegates bounded purchasing authority to an AI agent wallet with strict `limitPerUse`, `periodLimit`, `totalLimit`, vendor `allowlistRoot`, and instant revocation (including guardian kill-switch).

---

## 8. Glossary

- **Grantor**: Address granting authority on its behalf.
- **Delegate**: Address authorized to exercise the delegation within its rules.
- **Scope**: Named, admin-registered capability template (`scopeId = keccak256(bytes(name))`).
- **Sub-delegation**: Child delegation created by a parent's delegate (`parentId != 0`), strictly bounded by the parent's remaining limits, window, allowlist, and depth (max 3).
- **Co-Signer**: Optional third party who must call `approve(id)` before a delegation becomes active.
- **Trigger Oracle**: Optional address that must call `fireTrigger(id)` to activate a conditional delegation.
- **Guardian**: Emergency address set by a grantor (`setGuardian`) authorized to revoke any of the grantor's delegations.
- **Witness**: Address with `WITNESS_ROLE` (notary/consulate) that records an on-chain attestation (`attestWitness`) with an off-chain `noteHash`.
- **Verifier**: Trusted off-chain service holding `VERIFIER_ROLE` that checks `verify()` and submits `recordUse()` or `logDenied()`.
- **Lazy Cascade Revocation**: Revoking a parent marks only the parent's `revoked = true`; descendant delegations fail `verify()` via ancestor traversal without O(n) child loops.

---

## 9. Known Limitations

- **Wallet is not a person**: On-chain addresses represent cryptographic keys, not verified human identities; real-world identity binding happens off-chain (e.g., via KYC, consulate witnesses, or encrypted `detailsHash` records).
- **Real-world actions are not observable on-chain**: The smart contract cannot observe whether a parcel was handed over or a door opened; authorized `VERIFIER_ROLE` services report usage (`recordUse`) and denials (`logDenied`).
- **Geofence and Zero-Knowledge Proofs (ZKP) are NOT implemented**: Location-based geofencing and ZK privacy proofs for hidden limits/identities are explicitly out of scope for Phase 1 and deferred to future work.

---

## 10. Decisions Log

| # | Decision | Rationale |
|---|---|---|
| 1 | Placed monorepo under `delegation-ledger/` inside workspace | Matches exact directory layout in specification (`delegation-ledger/package.json`, etc.). |
| 2 | Configured `workspaces: ["contracts", "shared"]` in Phase 1 | `backend`, `frontend`, `sdk`, `agent-demo` are README-only placeholders in Phase 1; omitting them from `workspaces` prevents npm errors until Phase 2 adds their `package.json` files. |
| 3 | Split `Delegation` and `Rules` storage structs + chunked EIP-712 `bytes.concat(abi.encode(...))` | Prevents Solidity stack-too-deep both with `viaIR: true` and under `solidity-coverage` instrumentation (which can alter compiler pipeline). |
| 4 | Time interval `[validFrom, validUntil)` (`block.timestamp >= validUntil` is `EXPIRED`) | Consistent with `[startMinute, endMinute)` half-open interval semantics; advancing time by `duration` immediately transitions to `EXPIRED`. |
| 5 | `validFrom == 0` defaults to `uint64(block.timestamp)` during creation | Allows callers to pass `0` for "effective immediately" while storing a concrete start timestamp for `periodStart` and `NOT_YET_VALID` checks. |
| 6 | `maxUses` forced to `1` when `scope.oneTimeUse == true` | Guarantees single-use scopes cannot accidentally be created as multi-use or unlimited. |
| 7 | `periodSeconds == 0` requires `periodLimit == 0` (and `periodSeconds > 0` requires `periodLimit > 0`) | Enforces consistent periodic limit rules without silent misconfigurations. |
| 8 | When `allowedDaysMask == 0`, require `startMinute == 0 && endMinute == 0`; when non-zero, require `allowedDaysMask <= 127`, `startMinute < endMinute <= 1440`, and `utcOffsetMinutes` in `[-720, 840]` | Prevents ambiguous or invalid time-window definitions. |
| 9 | Sub-delegation time window requires identical `utcOffsetMinutes` when parent has a window (`allowedDaysMask != 0`) | Ensures child `[startMinute, endMinute)` and weekday mask subset comparisons against parent are exact without timezone wrap-around ambiguity. |
| 10 | `getStatus(id)` evaluates delegation `id`'s own state; `verify()` performs ancestor walk returning `PARENT_INVALID` | Preserves O(1) lazy revocation (parent revocation does not mutate child storage) while `verify()` enforces full ancestor validity. |
| 11 | `revokeWithSig(id, deadline, sig)` checks `d.grantor`'s nonce first and falls back to `guardianOf[d.grantor]`'s nonce | Matches the 3-argument function signature `revokeWithSig(id, deadline, sig)` while supporting gasless revocation by either the grantor or their guardian. |
| 12 | `getChain(id)` returns IDs ordered leaf-to-root `[id, parentId, grandparentId]` (max length 3) | Matches natural `parentId` traversal order with zero extra allocation/reversal gas. |
| 13 | Constructor grants `DEFAULT_ADMIN_ROLE` and `SCOPE_ADMIN_ROLE` to deployer (`msg.sender`) | Simplifies single-step deployment; deployer can subsequently grant/renounce `VERIFIER_ROLE`, `WITNESS_ROLE`, and `SCOPE_ADMIN_ROLE`. |
| 14 | `evmVersion: "shanghai"` in `hardhat.config.ts` | Matches Phase 1 target; if Avalanche Fuji RPC rejects `PUSH0` during a future deployment, switch `evmVersion` to `"paris"` and document here. |
| 15 | Pinned `@openzeppelin/contracts` to `5.1.0` | OpenZeppelin v5.2+ uses Cancun `mcopy` (`Bytes.sol`), which is incompatible with `evmVersion: "shanghai"`; `5.1.0` compiles cleanly for `shanghai` and `paris`. |
| 16 | SQLite (`better-sqlite3` v13) for backend indexer, vault, challenges, and notifications | Embedded zero-config persistence supporting WAL mode, atomic challenge locking (`UPDATE ... WHERE status = 'RESPONDED'`), and Node 26 compatibility without requiring an external Postgres instance. |
| 17 | AES-256-GCM encrypted vault (`delegation_secrets`) with canonical JSON SHA-256/Keccak verification | Ensures personal details and allowlist references remain encrypted at rest off-chain while guaranteeing `keccak256(canonicalJson(details)) == detailsHash` on-chain. |
| 18 | Read-only mode when wallet private keys are empty in `.env` | Server boots cleanly without `RELAYER_PRIVATE_KEY`, `VERIFIER_PRIVATE_KEY`, or `ORACLE_PRIVATE_KEY`, serving all read/indexer endpoints and returning `503 READ_ONLY_MODE` for write endpoints. |
| 19 | Two-step EIP-712 Challenge-Response (`DelegationLedgerChallenge` v1) before `verify` and `recordUse` | Prevents QR screenshot replay and request-swapping attacks: the delegate signs exact `(delegationId, nonce, verifier, scopeId, amount, refHash, expiresAt)` with a 2-minute TTL and single-use consumption lock. |
| 20 | `minimalDisclosure` in `POST /api/verify` | Exposes only scope label, `limitPerUse`, validity window, time-window description, and identity badges to verifiers; encrypted `details` and `allowlistRefs` are never returned. |
| 21 | Strict access control on `GET /api/delegations/:id` and `/details` | Requires EIP-191 JWT authentication and restricts decrypted details to `grantor`, `delegate`, `coSigner`, or `guardianOf[grantor]`. |
| 22 | Demo funding restricted to `DEMO_FUNDING=true` + `is_demo_persona=1` | Allows throwaway demo wallets to submit direct transactions (`approve`, `flagDispute`, `setGuardian`) without exposing the relayer wallet as an open faucet. |
| 23 | Self-reported location stored as `"unverified location hint"` | Records optional verifier location strings in `usage_logs` for audit context while explicitly marking them non-enforcing (no geofence). |
| 24 | Deterministic JSON/PDF audit export (`bundleHash = sha256(canonicalJson(bundle))`) | Produces verifiable audit bundles signed by verifier/relayer key (when available) with embedded explorer links and QR code in PDF output. |
| 25 | Offline attestation (`DelegationLedgerOffline` v1) capped at 10 minutes (`600s`) | Bounds the revocation-window risk when verifying against a cached signed revocation snapshot without live RPC access. |
| 26 | `@dl/sdk` TypeScript verifier client with typed `ReasonCode` and retries | Gives external industry systems (and frontend mock adapters) a 10-line integration path (`createChallenge`, `waitForProof`, `verify`, `recordUse`). |
| 27 | Mock industry adapters under `/adapters/*` (`courier`, `bank`, `hospital`, `smart-home`, `gov`, `ai-agent`) | Clearly labelled as mock systems representing real industry software, all backed by the same core `DelegationRegistry` contract via `@dl/sdk`. |
| 28 | Pure Node orchestrators (`scripts/demo-local.ts`, `scripts/demo-fuji.ts`, `scripts/seed-demo.ts`) | Provides one-command `npm run demo:local` and safe `npm run demo:fuji` (refuses to start if `.env` secrets are empty) without fragile shell scripts. |
| 29 | Repo-wide `scripts/secret-scan.ts` + property/fuzz contract tests | Guards against accidental private-key commits and validates numeric/sub-delegation invariants across randomized inputs. |

---

## 11. Backend API Reference (Phase 2)

> **Base URL**: `/api` (default `http://localhost:3001/api`). All error responses follow `{ "error": { "code": string, "message": string, ... } }`.
>
> **Direct-Wallet Actions**: `approve`, `flagDispute`, `setGuardian`, `fireTrigger` (when custom oracle), and `attestWitness` are submitted directly by the user's/oracle's/witness's own wallet on-chain (not relayed by the backend), except `POST /api/oracle/trigger` which simulates an admin-triggered oracle for demos.

### 11.1 System & Configuration
| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Health check, active chainId, contract address, `readOnlyMode`, `capabilities`, and `lastIndexedBlock`. |
| `GET` | `/api/config` | Public | Chain config, registered scopes, `reasonCodes`, `statuses`, and EIP-712 domain/type definitions (`eip712`, `challengeEip712`, `offlineEip712`). |
| `GET` | `/api/templates` | Public | 8 industry templates with bilingual (English + Urdu) sample summaries. |

### 11.2 Authentication (EIP-191)
| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/api/auth/nonce` | Public | Body `{ address }`. Issues a 5-minute single-use sign-in message. |
| `POST` | `/api/auth/login` | Public | Body `{ address, signature }`. Verifies EIP-191 signature and returns a 1-hour JWT (`{ token, expiresIn, address, isAdmin }`). |

### 11.3 Gasless Relayer & Demo Funding
| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/nonce/:address` | Public | Reads current on-chain EIP-712 `nonces(address)` from `DelegationRegistry`. |
| `POST` | `/api/relay/create` | Public (EIP-712 sig) | Validates canonical `detailsHash` and Merkle `allowlistRoot`, simulates `createDelegationWithSig`, submits tx, encrypts `details` + `allowlistRefs` (AES-256-GCM), returns `{ delegationId, txHash }`. Rate-limited & daily-capped per grantor. |
| `POST` | `/api/relay/revoke` | Public (EIP-712 sig) | Simulates and submits `revokeWithSig`, returns `{ delegationId, txHash }`. |
| `POST` | `/api/demo/fund` | Public (allowlisted) | Only active when `DEMO_FUNDING=true`; sends `DEMO_FUND_AMOUNT` to addresses registered with `isDemoPersona=true`. |

### 11.4 Challenge-Response Verification & Usage Logging
| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/api/challenge` | Public | Body `{ delegationId, scopeId, amount, refHash?, verifierLabel, location? }`. Creates a 2-minute single-use challenge and returns `{ challengeId, nonce, expiresAt, typedData }`. |
| `POST` | `/api/challenge/:id/respond` | Public (EIP-712 sig) | Body `{ signature }`. Verifies EIP-712 `Challenge` signature from `delegation.delegate` and marks challenge `RESPONDED`. |
| `GET` | `/api/challenge/:id` | Public | Returns current challenge status (`PENDING`, `RESPONDED`, `EXPIRED`, `CONSUMED`). |
| `GET` | `/api/challenge/:id/stream` | Public | Server-Sent Events (SSE) stream of challenge status updates. |
| `POST` | `/api/verify` | Public | Body `{ challengeId, amount?, refHash?, scopeId? }`. Enforces request-swap checks, builds Merkle proof if needed, calls `contract.verify`, returns `{ valid, reasonCode, reasonText, minimalDisclosure }`. |
| `POST` | `/api/use` | Public (`VERIFIER_ROLE` backend) | Body `{ challengeId, usageRef, location? }`. Atomically consumes challenge, calls `recordUse` (or `logDenied` on failure), logs optional location as `"unverified location hint"`. |

### 11.5 Delegations, Audit, Disputes & Stats
| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/delegations` | Public | Query `?grantor=&delegate=&status=&guardian=`. Returns public delegation metadata, badges, and bilingual summaries (never decrypted private details). |
| `GET` | `/api/delegations/:id` | JWT (Authorized party) | Returns full delegation + decrypted `details` and `allowlistRefs` for `grantor`, `delegate`, `coSigner`, or `guardian`. |
| `GET` | `/api/delegations/:id/details` | JWT (Authorized party) | Returns `{ delegationId, details, allowlistRefs }` for authorized parties (`403` otherwise). |
| `GET` | `/api/delegations/:id/chain` | Public | Returns leaf-to-root sub-delegation chain. |
| `GET` | `/api/delegations/:id/witnesses` | Public | Returns `WitnessAttested` events and witness badges. |
| `GET` | `/api/activity` | Public | Query `?delegationId=`. Returns indexed on-chain events. |
| `GET` | `/api/stats` | Public | Aggregate counts of delegations, active, revoked, uses, denials, anomalies. |
| `POST` | `/api/disputes` | JWT | Body `{ delegationId, usageRef }`. Instructs grantor to submit `flagDispute` directly from their wallet (`202`/`400` guidance). |

### 11.6 Identities, Oracle, Anomalies, Notifications, Export & Offline Mode
| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/api/identities` | JWT (`DEFAULT_ADMIN_ROLE`) | Registers/updates mock identity badge (`displayName`, `verifiedBy`, `level`, `isDemoPersona`). |
| `GET` | `/api/identities` | Public | Lists registered identity badges. |
| `GET` | `/api/identities/:address` | Public | Fetches badge for a single address. |
| `POST` | `/api/oracle/trigger` | JWT (`DEFAULT_ADMIN_ROLE`) | Calls `fireTrigger(delegationId)` using `ORACLE_PRIVATE_KEY`. |
| `GET` | `/api/anomalies` | Public | Lists triggered anomaly alerts (`MAX_LIMIT_BURST`, `OFF_HOURS_USAGE`, `REPEATED_DENIALS`, `RAPID_USE_AFTER_CREATION`, `BREAK_GLASS_USAGE`). |
| `GET` | `/api/notifications` | JWT | Lists notifications for the authenticated address. |
| `GET` | `/api/events` | JWT | SSE stream of live notifications for the authenticated user (or all for admin). |
| `GET` | `/api/export/:id` | Public | Query `?format=json|pdf`. Exports deterministic signed audit bundle JSON (`bundleHash`) or PDF with QR code. |
| `GET` | `/api/revocation-snapshot` | Public | Returns signed list of revoked delegation IDs for offline verification. |
| `POST` | `/api/offline/verify-proof` | Public | Verifies EIP-712 `OfflineAttestation` (max TTL 600s) against a signed revocation snapshot. |

