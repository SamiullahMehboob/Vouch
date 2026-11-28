# Feature Status

| Feature | Status | Notes |
|---------|--------|-------|
| Contract Allowlist & Normalization | ✅ Done | Normalization uses `@dl/shared/refHash`. |
| Backend Tests | ✅ Done | 100% passing tests (Anti-replay, revocation race). |
| Frontend Demo Personas Removed | ✅ Done | Real MetaMask only now. |
| Scaffolding for 17 pages | ✅ Done | New structure (connect, dashboard, verify, sign, etc). |
| EIP-712 Challenge Flow | ✅ Done | Implemented in `/sign/[id]` and `/verify`. |
| Speech Service | ✅ Done | Chunking, `voiceschanged` polling, Play/Pause. |
| E2E Tests | ⚠️ Partial | Scaffolded concept, but focused on manual core flows. |
| Environment Security | ✅ Done | Empty `.env.example` and `npm run secret-scan` passing. |
