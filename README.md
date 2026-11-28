# Delegation Ledger

A revocable, scoped, auditable authority-delegation platform on Avalanche Fuji.

## Overview
Delegation Ledger allows grantors to cryptographically delegate authority to a delegate. This authority is scoped, limited (by amount, time, uses), and can be revoked instantly. The platform uses Avalanche Fuji for on-chain integrity and zero-custody delegation rules, and a lightweight off-chain backend for EIP-712 challenge-response flows and privacy-preserving data.

## Features
- **Zero Custody:** Private keys never leave the browser. Real MetaMask only.
- **Granular Scopes:** Restrict delegations by time windows, max uses, period limits, etc.
- **EIP-712 Challenges:** Prove authority to verifiers securely against replay attacks.
- **Instant Revocation:** Revoke access instantly on-chain.
- **Speech Service:** Accessibility-first text-to-speech engine with English and Urdu support.

## Packages
- `@dl/shared`: Types and shared constants.
- `@dl/sdk`: SDK for interacting with the contract.
- `@dl/backend`: Node.js Express backend and SQLite DB.
- `@dl/contracts`: Hardhat smart contracts.
- `@dl/frontend`: Next.js App Router frontend.

## Quickstart
1. Set up `.env` files using `.env.example` as a template (keep private keys safe).
2. Install dependencies: \`npm install\`
3. Build shared libs: \`npm --workspace=@dl/shared run build && npm --workspace=@dl/sdk run build\`
4. Run backend: \`npm --workspace=@dl/backend run dev\`
5. Run frontend: \`npm --workspace=@dl/frontend run dev\`
# Vouch
