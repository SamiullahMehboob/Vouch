# Security Model & Honest Limitations

## Known Limitations & Mitigations

1. **Wallet Is Not a Person**: On-chain addresses are cryptographic keys, not verified human beings.
   - *Mitigation*: Mock issuer identity badges (`identities` table) and `WITNESS_ROLE` notary/consulate attestations bind real-world identity off-chain.
2. **Oracle Problem (Real-World Actions)**: The EVM cannot observe whether a parcel was physically handed over or a door opened.
   - *Mitigation*: Only `VERIFIER_ROLE` services can call `recordUse` / `logDenied`, and grantors can call `flagDispute(id, usageRef)` on contested uses.
3. **Offline-Mode Revocation Window**: In offline mode (`/api/offline/verify-proof`), a verifier checks against a cached signed revocation snapshot. Any revocation occurring after `snapshotGeneratedAt` is undetected until sync.
   - *Mitigation*: Offline attestations are strictly capped at a 10-minute (`600s`) max TTL and explicitly return a `revocationWindowRisk` warning.
4. **Key Loss & Social Recovery**: If a user loses their wallet key, they lose direct signing ability.
   - *Mitigation*: Grantors can assign an emergency `guardianOf[grantor]` (`setGuardian`) who can immediately revoke all active delegations. Future work: ERC-4337 social recovery wallets.
5. **Metadata Visibility on Public Chains**: Even though personal details stay encrypted off-chain (`detailsHash` only on-chain), the relationship graph (`grantor`, `delegate`, `scopeId`, timestamps) is visible on public EVMs.
   - *Mitigation & Future Work*: Minimal disclosure in `/api/verify`, encrypted off-chain vault, and future migration path to a permissioned Avalanche L1 (Subnet) or zero-knowledge proofs (ZKP) for hidden limits and identities.
6. **Legal Recognition**: Smart contract records provide cryptographic non-repudiation but do not automatically replace statutory powers of attorney in every jurisdiction without local e-signature / notary integration (`WITNESS_ROLE`).

## Implemented Hardening Controls
- **Anti-Replay & Anti-Swap**: 2-minute single-use EIP-712 Challenge-Response (`DelegationLedgerChallenge`), atomic SQLite `UPDATE ... WHERE status = 'RESPONDED'`, and request-swap verification (`amount`, `refHash`, `scopeId`).
- **Vault Encryption**: AES-256-GCM with canonical JSON hash verification (`keccak256(canonicalJson(details)) == detailsHash`).
- **Input & DB Safety**: `zod` schema validation on every route, `1mb` JSON limit, `helmet`, `cors` locked to `FRONTEND_ORIGIN`, `express-rate-limit` + daily relay cap, and parameterized SQLite queries only.
- **Secret Hygiene**: `npm run secret-scan` verifies zero non-empty `.env` secrets or 64-hex private keys in tracked files.
