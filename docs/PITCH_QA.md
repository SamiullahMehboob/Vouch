# Pitch Q&A — Prepared Answers

1. **Why blockchain and not a centralized database?**
   A single database owned by one company cannot give a courier, a hospital, a bank, and a government desk a shared, tamper-evident source of truth for *revocation* and *audit logs*. On-chain state guarantees that when Sara revokes Ali's authority, *no* verifier anywhere can accept an old authorization.
2. **What about legal validity?**
   Cryptographic EIP-712 signatures provide strong non-repudiation, and `WITNESS_ROLE` lets notaries or consulates attach on-chain attestations (`attestWitness`). Full statutory equivalence depends on local e-signature laws (like Pakistan's ETO 2002 / eIDAS), so Delegation Ledger pairs on-chain proof with signed PDF/JSON audit bundles.
3. **What happens if a user loses their private key?**
   Grantors can designate an emergency **Guardian** (`setGuardian`) who can immediately revoke all active delegations (`wardsOf`) without needing the lost key. Long-term, ERC-4337 smart accounts add social recovery.
4. **How is this different from OAuth or the EU Digital Identity Wallet (EUDI)?**
   OAuth delegates *API tokens* between web servers; EUDI focuses on *identity credentials*. Delegation Ledger is a *cross-industry authority-delegation layer* with numeric caps, rolling budgets, time windows, lazy sub-delegation, and live anti-replay challenges—without storing personal data on-chain.
5. **What about privacy of the relationship graph?**
   Personal details (`detailsHash`) are encrypted off-chain with AES-256-GCM and restricted to involved parties; verifiers receive only `minimalDisclosure`. Public EVM metadata (`grantor`, `delegate`, `scopeId`) is acknowledged in `SECURITY.md` and can migrate to a permissioned Avalanche L1 or ZKP layer.
6. **Who runs the chain in production?**
   Phase 1/2 targets **Avalanche Fuji C-Chain** (and Avalanche Mainnet or a dedicated permissioned **Avalanche L1 Subnet** for regulated enterprises).
7. **How are verifiers onboarded?**
   An administrator grants `VERIFIER_ROLE` to vetted verifier service addresses; verifiers integrate in 10 lines using `@dl/sdk`.
8. **What is the business model?**
   SaaS / API usage tiers for enterprise verifiers (logistics, banks, clinics), gasless relayer sponsorship plans, and managed private Avalanche L1 deployments.
