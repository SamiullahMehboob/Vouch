# Delegation Ledger — Smart Contract Specification (`DelegationRegistry.sol`)

Target EVM: Solidity `0.8.24`, `evmVersion: "shanghai"`, Avalanche Fuji C-Chain (`43113`) & Local Hardhat (`31337`).
Uses OpenZeppelin v5.1.0 `AccessControl`, `Pausable`, `EIP712`, `ECDSA`, `MerkleProof`.

## Roles
- `DEFAULT_ADMIN_ROLE` (`0x00...00`): Manage roles, `pause()`, `unpause()`, `setMaxDuration()`.
- `SCOPE_ADMIN_ROLE`: `registerScope()`, `setScopeActive()`.
- `VERIFIER_ROLE`: `recordUse()`, `logDenied()`.
- `WITNESS_ROLE`: `attestWitness()`.

## Functions
- `registerScope(string name, bool requiresLimit, bool oneTimeUse, bool allowSubDelegation)`
- `setScopeActive(bytes32 scopeId, bool active)`
- `createDelegation(DelegationParams p) returns (uint256 id)`
- `createDelegationWithSig(DelegationParams p, address grantor, uint256 deadline, bytes sig) returns (uint256 id)`
- `approve(uint256 id)` — Co-signer dual-control approval
- `fireTrigger(uint256 id)` — Conditional oracle trigger
- `revoke(uint256 id)` / `revokeWithSig(uint256 id, uint256 deadline, bytes sig)` — Grantor or Guardian
- `setGuardian(address guardian)` — Assigns/clears emergency guardian
- `attestWitness(uint256 id, bytes32 noteHash)` — Notary/consulate attestation
- `recordUse(uint256 id, address delegate, uint256 amount, bytes32 refHash, bytes32[] proof, bytes32 usageRef)`
- `logDenied(uint256 id, address delegate, ReasonCode reason, bytes32 usageRef)`
- `flagDispute(uint256 id, bytes32 usageRef)`
- `verify(uint256 id, address delegate, bytes32 scopeId, uint256 amount, bytes32 refHash, bytes32[] proof) view returns (bool valid, ReasonCode reason)`
- `getDelegation(uint256 id)`, `getRules(uint256 id)`, `getStatus(uint256 id)`, `getChain(uint256 id)`, `getDelegationsByGrantor(address)`, `getDelegationsByDelegate(address)`, `getScope(bytes32)`, `listScopeIds()`, `nonces(address)`, `guardianOf(address)`, `wardsOf(address)`, `witnessCount(uint256)`

## Events
`ScopeRegistered`, `ScopeActiveChanged`, `Created`, `Approved`, `TriggerFired`, `Revoked`, `GuardianSet`, `WitnessAttested`, `Used`, `Denied`, `Disputed`, `MaxDurationUpdated`.

## Reason Codes (`ReasonCode` enum)
`0 OK`, `1 NOT_FOUND`, `2 REVOKED`, `3 EXPIRED`, `4 NOT_YET_VALID`, `5 PENDING_APPROVAL`, `6 TRIGGER_NOT_FIRED`, `7 WRONG_DELEGATE`, `8 WRONG_SCOPE`, `9 OVER_LIMIT`, `10 OVER_TOTAL_LIMIT`, `11 OVER_PERIOD_LIMIT`, `12 CONSUMED`, `13 OUTSIDE_TIME_WINDOW`, `14 NOT_IN_ALLOWLIST`, `15 PARENT_INVALID`, `16 PAUSED`.

## EIP-712 Domain & Types
- Domain: `name = "DelegationRegistry"`, `version = "1"`.
- `CreateDelegation(DelegationParams params,address grantor,uint256 nonce,uint256 deadline)`
- `RevokeDelegation(uint256 id,uint256 nonce,uint256 deadline)`
- Challenge (off-chain): Domain `DelegationLedgerChallenge` v1, `Challenge(uint256 delegationId,bytes32 nonce,address verifier,bytes32 scopeId,uint256 amount,bytes32 refHash,uint64 expiresAt)`.
