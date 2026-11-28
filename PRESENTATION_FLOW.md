# Presentation Flow

1. **Introduction (1 min):** Explain the problem (unscoped, irrevocable authority).
2. **Grantor Flow (2 mins):** 
   - Connect MetaMask as the Grantor.
   - Create a new delegation using the wizard (e.g. "Hospital Bills").
   - Set limits (max 500 AVAX, valid for 30 days).
   - Sign transaction.
3. **Delegate Flow (1 min):**
   - Switch wallet to Delegate.
   - Show the received delegation on the dashboard.
4. **Verifier & Challenge Flow (2 mins):**
   - Open `/verify` as the Verifier (staff).
   - Verifier requests proof of authority.
   - Delegate scans QR or opens `/sign/[id]` to sign the EIP-712 challenge.
   - Verifier dashboard updates instantly to "Verified".
5. **Revocation (1 min):**
   - Grantor revokes access.
   - Show that verifier flow now fails with "REVOKED".
