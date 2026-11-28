# Delegation Ledger — Test & Hardening Report

## 1. Test Checklist Table

| Test Case | Layer | Result | Notes / Measured Timing |
|---|---|---|---|
| Create delegation (direct + EIP-712 gasless) | Contract + Backend | ✅ PASS | Avg gas `324,430` (direct) / `354,931` (`WithSig`) |
| Verify valid (`ReasonCode.OK = 0`) | Contract + Backend + UI | ✅ PASS | Verified in contract, Vitest, E2E, and Playwright |
| Verify after expiry (`ReasonCode.EXPIRED = 3`) | Contract | ✅ PASS | Half-open `[validFrom, validUntil)` |
| Over limit (`OVER_LIMIT = 9`, `OVER_TOTAL_LIMIT = 10`, `OVER_PERIOD_LIMIT = 11`) | Contract + Backend + Agent | ✅ PASS | Verified in contract, API, and AI-Agent demo |
| Wrong delegate (`WRONG_DELEGATE = 7` / `WRONG_SIGNER`) | Contract + Backend | ✅ PASS | Rejected at `/challenge/:id/respond` (403) and contract |
| One-time use twice (`CONSUMED = 12`) | Contract + Backend + E2E | ✅ PASS | `oneTimeUse` forces `maxUses = 1`; 2nd verify returns 12 |
| Revoke (`REVOKED = 2`) | Contract + Backend + UI | ✅ PASS | Gas `43,483` (`revoke`) / `81,624` (`revokeWithSig`) |
| Cascade revoke (`PARENT_INVALID = 15`) | Contract + Graph UI | ✅ PASS | Depth 3 lazy ancestor walk; O(1) parent revoke |
| Sub-delegation exceeding parent | Contract + Fuzz + UI | ✅ PASS | Reverts on budget, expiry, or window violation |
| QR replay / unresponded / expired / request swap | Backend | ✅ PASS | Atomic single-use lock + 120s TTL + swap check |
| Non-grantor revoke | Contract | ✅ PASS | Only `grantor` or `guardianOf[grantor]` permitted |
| SQL-injection style inputs | Backend (`hardening.test.ts`) | ✅ PASS | Rejected with `400 VALIDATION_ERROR`; parameterized SQL |
| Revocation-race (revoke then immediate verify) | Backend (`hardening.test.ts`) | ✅ PASS | Both tests in `hardening.test.ts` completed in `730ms` (< 5s SLA) |
| Randomized property/fuzz invariants (20 runs) | Contract (`DelegationRegistry.fuzz.test.ts`) | ✅ PASS | `usedTotal <= totalLimit`, `usesCount <= maxUses` |
| Secret scan (`npm run secret-scan`) | Repo-wide | ✅ PASS | 178 files scanned, 0 secrets found |
| Local vs Fuji parity | Config & Scripts | ✅ PASS (Local) / ⏳ Fuji Pending | Fuji deployment requires user's test wallet keys (see `FUJI_RUNBOOK.md`) |

## 2. Suite Execution Summary
- **Contracts (`npm run test:contracts`)**: `24 passing` (22 unit/integration + 2 property/fuzz invariant suites).
- **Backend (`npm run test:backend`)**: `2 test files passed, 18 passed, 0 failed` (`api.test.ts` + `hardening.test.ts`).
- **Backend E2E (`npm run e2e:local`)**: `20 passed, 0 failed`.
- **SDK (`npm run test:sdk`)**: `1 test file passed, 3 passed, 0 failed`.
- **AI-Agent Demo (`npm run agent:demo`)**: Exited `0` (order #1 approved, over-limit rejected `9`, unapproved vendor rejected `14`, post-revoke rejected `2`).
- **Frontend Vitest (`npm run test:frontend`)**: `3 test files passed, 8 passed, 0 failed`.
- **Frontend Next.js Build (`npm run build:frontend`)**: Passed (`next build` + lint + `tsc --noEmit`).
- **Frontend Playwright (`npm run e2e:frontend`)**: `1 passed` (Sara creates -> Ali QR -> Clerk `ALLOWED` -> Urdu RTL -> Sara revokes -> Clerk `NOT ALLOWED (REVOKED)` -> 0 console errors).

## 3. Contract Gas Report (`REPORT_GAS=true`)
Deployment: `3,834,722` gas (`6.4%` of block limit).
- `registerScope`: avg `103,257`
- `createDelegation`: avg `324,430` (min `231,370`, max `493,105`)
- `createDelegationWithSig`: avg `354,931`
- `recordUse`: avg `100,963` (min `63,761`, max `262,598`)
- `revoke`: avg `43,483` | `revokeWithSig`: avg `81,624`
- `approve`: avg `46,648` | `fireTrigger`: `34,500` | `setGuardian`: avg `98,754` | `attestWitness`: `51,199` | `flagDispute`: `27,010` | `logDenied`: `28,146`

## 4. Static Analysis & `npm audit`
- **Slither**: Not installed in this Linux environment (`slither` binary unavailable). To run locally: `pip install slither-analyzer && slither contracts/contracts/DelegationRegistry.sol`. Manual review verified checks-effects-interactions on `recordUse`, bounded depth-3 ancestor loops, and `AccessControl` role guards on all privileged functions.
- **`npm audit --omit=dev`**: Reported 8 production vulnerabilities (5 moderate, 3 high — notably `zod < 4.6.6` DoS on oversized constrained collections, mitigated by our `1mb` JSON body limit and bounded `max(2000)`/`max(4000)` Zod string/array caps).
