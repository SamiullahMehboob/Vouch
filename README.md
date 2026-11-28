# Delegation Ledger

**Delegation Ledger** is a revocable, scoped, auditable authority-delegation platform (*who may act on whose behalf, for what, up to what limit, until when*) built on EVM (target: **Avalanche Fuji C-Chain**, Chain ID `43113`).

> **Not a finance product**: limits are plain unsigned integers enforced on-chain; no tokens or payments move through the contract. Personal details stay encrypted off-chain (AES-256-GCM) with only a hash on-chain.

## Why Blockchain?
A single centralized database cannot give independent verifiers (couriers, banks, hospitals, smart locks, government desks) a shared, tamper-evident source of truth for **instant revocation** and **immutable usage audit logs**.

## Architecture

```mermaid
flowchart LR
  User["Grantor / Delegate / Co-Signer / Guardian"] -->|EIP-712 or Direct Tx| Web["Next.js Frontend (/grantor, /delegate, /verifier, /adapters/*)"]
  Web -->|REST / SSE| API["Express Backend + Relayer + Indexer"]
  API -->|AES-256-GCM| DB[(SQLite Vault & Cache)]
  API -->|eth_getLogs / Tx| Chain["DelegationRegistry.sol (Fuji / Localhost)"]
  Adapters["Industry Verifiers & AI Agent"] -->|"@dl/sdk"| API
```

## Folder Map

- [`contracts/`](./contracts) — Solidity `DelegationRegistry.sol`, Hardhat tests, property/fuzz tests, gas report, coverage, and Fuji/local deploy scripts.
- [`shared/`](./shared) — `@dl/shared` ABI, deployment manifest, EIP-712 constants, Merkle allowlist helper, industry templates, and bilingual EN/UR summary generator.
- [`backend/`](./backend) — Express API, gasless relayer, SQLite indexer, AES-256-GCM encrypted vault, 2-minute challenge-response verifier, anomaly engine, PDF/JSON exporter.
- [`frontend/`](./frontend) — Next.js App Router UI (Landing, Grantor, Delegate, Verifier Kiosk, Admin, Chain Graph, History, Mock Industry Adapters, Urdu RTL + Dark Mode + Demo Personas).
- [`sdk/`](./sdk) — `@dl/sdk` TypeScript verifier client (`createChallenge`, `waitForProof`, `verify`, `recordUse`).
- [`agent-demo/`](./agent-demo) — Scripted AI-agent bounded purchasing demo (`AI_AGENT_PURCHASE`).
- [`scripts/`](./scripts) — `seed-demo.ts`, `demo-local.ts`, `demo-fuji.ts`, `secret-scan.ts`.
- [`docs/`](./docs) — `ARCHITECTURE.md`, `API.md`, `CONTRACT.md`, `SECURITY.md`, `INDUSTRY_GUIDE.md`, `DEMO_SCRIPT.md`, `PITCH_QA.md`, `TEST_REPORT.md`, `FUJI_RUNBOOK.md`.

## One-Command Local Demo

```bash
npm install
npm run compile
npm run build:shared
npm run build:sdk
npm run demo:local
```

Then open `http://localhost:3000`.

## Avalanche Fuji Demo

See [`docs/FUJI_RUNBOOK.md`](./docs/FUJI_RUNBOOK.md) for beginner step-by-step instructions, then run:

```bash
npm run demo:fuji
```

## Test & Verification Commands

```bash
npm run test:contracts     # Hardhat unit + property/fuzz tests
npm run test:backend       # Vitest API + hardening tests
npm run test:sdk           # @dl/sdk unit tests
npm run test:frontend      # Vitest React component + EIP-712 + wizard tests
npm run build:frontend     # Next.js production build + lint + typecheck
npm run e2e:local          # Backend 3-wallet parcel E2E
npm run e2e:frontend       # Playwright browser E2E (Demo Mode parcel flow)
npm run agent:demo         # Scripted AI-agent purchase demo
npm run secret-scan        # Repo-wide secret & private-key scan
```

## Screenshots (Placeholders)

- `docs/screenshots/landing.png` — Landing overview & industry template cards
- `docs/screenshots/grantor-wizard.png` — Grantor wizard with plain-language summary & Read-to-me
- `docs/screenshots/verifier-kiosk.png` — Verifier kiosk ALLOWED / NOT ALLOWED screen
- `docs/screenshots/urdu-rtl.png` — Urdu RTL layout & status badges
