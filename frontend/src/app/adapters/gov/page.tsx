"use client";

import React, { useMemo, useState } from "react";
import { DelegationLedgerClient, scopeIdFromName } from "@dl/sdk";
import { Building2, CheckCircle2 } from "lucide-react";
import { API_BASE_URL } from "../../../lib/config";
import { buildChallengeTypedDataFromApi } from "../../../lib/eip712";
import { useWallet } from "../../../lib/wallet";
import { MockAdapterShell } from "../../../components/MockAdapterShell";

export default function GovAdapterPage() {
  const { signTypedData } = useWallet();
  const sdk = useMemo(
    () => new DelegationLedgerClient({ baseUrl: API_BASE_URL }),
    []
  );

  const [delegationId, setDelegationId] = useState("5");
  const [docRef, setDocRef] = useState("DOC-PASSPORT-789");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleCollect = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const ch = await sdk.createChallenge({
        delegationId: Number(delegationId),
        scopeId: scopeIdFromName("COLLECT_DOCUMENT"),
        amount: "0",
        reference: docRef,
        verifierLabel: "Mock Passport & Civic Desk",
      });
      const typed = buildChallengeTypedDataFromApi(
        ch.typedData as Parameters<typeof buildChallengeTypedDataFromApi>[0]
      );
      const signature = await signTypedData(
        typed.domain,
        typed.types,
        typed.message
      );
      await fetch(`${API_BASE_URL}/api/challenge/${ch.challengeId}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signature }),
      });
      const ver = await sdk.verify(ch.challengeId);
      if (!ver.valid) {
        setErr(`DENIED — Reason ${ver.reasonCode}: ${ver.reasonText}`);
        return;
      }
      const rec = await sdk.recordUse(ch.challengeId, docRef);
      setMsg(
        `Document ${docRef} handed over & logged on-chain (tx=${rec.txHash.slice(0, 12)}…).`
      );
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Collection failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <MockAdapterShell
      industry="Government Desk (Mock)"
      title="Civic & Passport Document Counter"
      subtitle="Overseas worker (Bilal) delegates his representative to collect/submit an official document; desk verifies via @dl/sdk."
    >
      <form
        onSubmit={handleCollect}
        className="max-w-lg space-y-4 rounded-3xl border border-borderc bg-surface p-6"
      >
        <div className="flex items-center gap-2 font-serif text-lg font-bold text-ink">
          <Building2 className="h-5 w-5 text-teal-700" />
          Verify Representative &amp; Hand Over Document
        </div>
        <div>
          <label className="block text-xs font-semibold text-muted">
            Delegation ID (COLLECT_DOCUMENT)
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
            Document Reference
          </label>
          <input
            type="text"
            value={docRef}
            onChange={(e) => setDocRef(e.target.value)}
            className="mt-1 min-h-[44px] w-full rounded-xl border border-borderc bg-canvas px-3 font-mono text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={busy}
          className="min-h-[46px] w-full rounded-xl bg-teal-700 text-sm font-bold text-white hover:bg-teal-800"
        >
          {busy ? "Verifying..." : "Verify & Log Document Handover"}
        </button>

        {msg && (
          <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-xs font-semibold text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{msg}</span>
          </div>
        )}
        {err && (
          <div className="rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
            {err}
          </div>
        )}
      </form>
    </MockAdapterShell>
  );
}
