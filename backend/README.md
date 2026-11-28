# Backend (Placeholder — Phase 2)

Planned responsibilities:
- Encrypted off-chain delegation details vault (storing personal/sensitive context referenced on-chain only by `detailsHash`).
- Relayer endpoint accepting EIP-712 `createDelegationWithSig` and `revokeWithSig` payloads.
- Industry verifier adapter services calling `DelegationRegistry.verify` and `recordUse` / `logDenied`.
