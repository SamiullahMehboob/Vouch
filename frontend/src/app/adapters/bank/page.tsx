"use client";

import React, { useMemo, useState } from "react";
import { DelegationLedgerClient, scopeIdFromName } from "@dl/sdk";
import { Landmark, ShieldAlert } from "lucide-react";
import { API_BASE_URL } from "../../../lib/config";
import { buildChallengeTypedDataFromApi } from "../../../lib/eip712";
import { useWallet } from "../../../lib/wallet";
import { MockAdapterShell } from "../../../components/MockAdapterShell";

export default function BankAdapterPage() {
  const { signTypedData, sendContractTx } = useWallet();
  const sdk = useMemo(
    () => new DelegationLedgerClient({ baseUrl: API_BASE_URL }),
    []
  );

  const [delegationId, setDelegationId] = useState("2");
  const [amount, setAmount] = useState("2500");
  const [invoiceRef, setInvoiceRef] = useState("INV-2026-01");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleRequestApproval = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const ch = await sdk.createChallenge({
        delegationId: Number(delegationId),
        scopeId: scopeIdFromName("APPROVE_PAYMENT"),
        amount,
        reference: invoiceRef,
        verifierLabel: "Mock Corporate Bank Portal",
      });
      const typed = buildChallengeTypedDataFromApi(
        ch.typedData as Parameters<typeof buildChallengeTypedDataFromApi>[0]
      );
      const signature = await signTypedData(
        typed.domain,
        typed.types,
        typed.message
      );
      const resp = await fetch(
        `${API_BASE_URL}/api/challenge/${ch.challengeId}/respond`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ signature }),
        }
      );
      if (!resp.ok) {
        const j = (await resp.json()) as { error?: { message?: string } };
        throw new Error(j.error?.message || "Signer mismatch");
      }
      const ver = await sdk.verify(ch.challengeId);
      if (!ver.valid) {
        setErrorMsg(
          `REJECTED — Reason ${ver.reasonCode} (${ver.reasonText}). Notice: only plain integers are compared; no tokens move.`
        );
        return;
      }
      const rec = await sdk.recordUse(ch.challengeId, invoiceRef);
      setStatusMsg(
        `Approval #${invoiceRef} for numeric limit ${amount} recorded on-chain (tx=${rec.txHash.slice(0, 12)}…).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Approval failed");
    } finally {
      setBusy(false);
    }
  };

  const handleCoSignerApprove = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const txHash = await sendContractTx("approve", [BigInt(delegationId)]);
      setStatusMsg(`Co-signer approval confirmed (${txHash.slice(0, 12)}…).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Co-signer approval failed");
    }
  };

  return (
    <MockAdapterShell
      industry="Banking Mock (No Money)"
      title="Corporate Payment Approval Screen"
      subtitle="Compares plain numeric amounts against APPROVE_PAYMENT ceilings and demonstrates optional co-signer dual control. Zero funds or tokens move."
    >
      <div className="rounded-2xl border border-teal-200 bg-teal-50/60 p-4 text-xs font-medium text-teal-950 dark:border-teal-800 dark:bg-teal-950/30 dark:text-teal-200">
        <strong>Non-Financial Reminder:</strong> Delegation Ledger only compares plain unsigned integers on-chain (`amount &lt;= limitPerUse`). Your bank&apos;s own ledger settles any real money off-chain.
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <form
          onSubmit={handleRequestApproval}
          className="space-y-4 rounded-3xl border border-borderc bg-surface p-6"
        >
          <div className="flex items-center gap-2 font-serif text-lg font-bold text-ink">
            <Landmark className="h-5 w-5 text-teal-700" />
            Accountant Request
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted">
              Delegation ID (APPROVE_PAYMENT)
            </label>
            <input
              type="number"
              min="1"
              value={delegationId}
              onChange={(e) => setDelegationId(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-borderc bg-canvas px-3 font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted">
              Numeric Approval Amount
            </label>
            <input
              type="number"
              min="1"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-borderc bg-canvas px-3 font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted">
              Invoice / Voucher Reference
            </label>
            <input
              type="text"
              value={invoiceRef}
              onChange={(e) => setInvoiceRef(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-borderc bg-canvas px-3 font-mono text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="min-h-[46px] w-full rounded-xl bg-teal-700 px-4 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            {busy ? "Checking Limits..." : "Verify & Record Approval"}
          </button>
        </form>

        <div className="space-y-4 rounded-3xl border border-borderc bg-surface p-6">
          <div className="font-serif text-lg font-bold text-ink">
            Second-Approver (Co-Signer) &amp; Result
          </div>
          <p className="text-xs text-muted">
            If this delegation requires dual-control (`PENDING_APPROVAL`), switch to the co-signer wallet and approve on-chain before requesting payment.
          </p>
          <button
            type="button"
            onClick={() => void handleCoSignerApprove()}
            className="min-h-[42px] rounded-xl border border-borderc bg-elevated px-4 text-xs font-bold text-ink hover:border-teal-600"
          >
            Co-Signer: Approve Delegation #{delegationId}
          </button>

          {statusMsg && (
            <div className="rounded-xl bg-emerald-50 p-3 text-xs font-semibold text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
              {statusMsg}
            </div>
          )}
          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>
      </div>
    </MockAdapterShell>
  );
}
