# Live Demo Script (3-Minute Timed) & Backup Plan

## 3-Minute Live Script
- **0:00–0:30 — The Problem**: Hold up a paper authorization letter. Explain how forged letters, shared passwords, and static PDFs cannot be revoked or capped.
- **0:30–1:15 — Create (Sara -> Ali)**: Open `/grantor` in **Demo Mode** (Sara). Pick **Parcel Pickup**, select Ali, point out the **Plain-Language Summary** + **"Read to me"**, and click **Sign EIP-712 Permit & Create** (gasless).
- **1:15–1:50 — QR + Live Challenge (Ali -> Clerk)**: Switch to Ali on `/delegate` to show his QR. Switch to `/verifier`, scan/enter ID, issue a **2-minute Challenge**, have Ali sign `"Prove it's me"`, and show the giant green **ALLOWED** screen (minimal disclosure only).
- **1:50–2:15 — Over-Limit Rejection**: Open `/adapters/bank` (Mock) and request an amount above `limitPerUse` -> instant **OVER_LIMIT (9)** rejection.
- **2:15–2:40 — LIVE REVOKE + Audit Log**: On `/grantor`, Sara clicks **Revoke Now** -> **Confirm**. Re-verify in `/verifier` -> instant red **NOT ALLOWED (REVOKED)**. Show `/history/1` and Export PDF.
- **2:40–3:00 — AI-Agent Mode**: Open `/adapters/ai-agent` (or terminal `npm run agent:demo`) showing an AI agent stopped by `limitPerUse`, `NOT_IN_ALLOWLIST`, and instant revocation.

## 60-Second Backup Plan (If Network / Browser Stalls)
1. Run `npm run agent:demo` in terminal — self-contained, prints the entire create -> allow -> over-limit -> allowlist -> revoke -> deny transcript in ~8 seconds.
2. Open `docs/TEST_REPORT.md` to show measured latencies and all passing tests.

## Day-Before Checklist
- [ ] Run `npm run demo:local` on the presentation laptop and verify `http://localhost:3000`.
- [ ] Verify audio works for Web Speech API `"Read to me"` button.
- [ ] Test Urdu RTL toggle (`اردو`) on `/`, `/grantor`, and `/verifier`.
- [ ] If presenting on Avalanche Fuji, confirm relayer wallet has >= `0.5 AVAX` and `npm run demo:fuji` passes health check.
- [ ] Run `npm run secret-scan` to ensure zero `.env` secrets are tracked.
