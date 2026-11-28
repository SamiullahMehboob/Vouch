"use client";

import React, { useMemo, useState } from "react";
import { DelegationLedgerClient, scopeIdFromName } from "@dl/sdk";
import { CheckCircle2, PackageCheck, ShieldX } from "lucide-react";
import { API_BASE_URL } from "../../../lib/config";
import { buildChallengeTypedDataFromApi } from "../../../lib/eip712";
import { useWallet } from "../../../lib/wallet";
import { MockAdapterShell } from "../../../components/MockAdapterShell";

export default function CourierAdapterPage() {
  const { signTypedData } = useWallet();
  const sdk = useMemo(
    () => new DelegationLedgerClient({ baseUrl: API_BASE_URL }),
    []
  );

  const [delegationId, setDelegationId] = useState("1");
  const [trackingNo, setTrackingNo] = useState("TRACK-PK-1001");
  const [parcelStatus, setParcelStatus] = useState<"HELD" | "RELEASED">("HELD");
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setResultMsg(null);
    setErrorMsg(null);
    try {
      const ch = await sdk.createChallenge({
        delegationId: Number(delegationId),
        scopeId: scopeIdFromName("COLLECT_PARCEL"),
        amount: "0",
        reference: trackingNo,
        verifierLabel: "Mock Courier Counter #1",
      });

      const typed = buildChallengeTypedDataFromApi(
        ch.typedData as Parameters<typeof buildChallengeTypedDataFromApi>[0]
      );
      const signature = await signTypedData(
        typed.domain,
        typed.types,
        typed.message
      );

      const respRes = await fetch(
        `${API_BASE_URL}/api/challenge/${ch.challengeId}/respond`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ signature }),
        }
      );
      if (!respRes.ok) {
        const j = (await respRes.json()) as { error?: { message?: string } };
        throw new Error(j.error?.message || "Challenge response rejected");
      }

      const ver = await sdk.verify(ch.challengeId);
      if (!ver.valid) {
        setErrorMsg(
          `REJECTED — Reason ${ver.reasonCode} (${ver.reasonText}): Parcel cannot be released.`
        );
        return;
      }

      const rec = await sdk.recordUse(ch.challengeId, trackingNo);
      setParcelStatus("RELEASED");
      setResultMsg(
        `Parcel ${trackingNo} RELEASED on-chain (tx=${rec.txHash.slice(0, 12)}…). Try submitting again to observe CONSUMED rejection.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Handover failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <MockAdapterShell
      industry="Logistics (Mock)"
      title="Courier Counter POS"
      subtitle="Hashes tracking number to refHash, verifies one-time COLLECT_PARCEL authority via @dl/sdk, and releases parcel."
    >
      <div className="grid gap-6 md:grid-cols-2">
        <form
          onSubmit={handleHandover}
          className="space-y-4 rounded-3xl border border-borderc bg-surface p-6"
        >
          <div>
            <label className="block text-xs font-semibold text-muted">
              Delegation ID (COLLECT_PARCEL)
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
              Tracking Number (Hashed to refHash)
            </label>
            <input
              type="text"
              value={trackingNo}
              onChange={(e) => setTrackingNo(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-borderc bg-canvas px-3 font-mono text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="min-h-[46px] w-full rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            {busy ? "Verifying via @dl/sdk..." : "Verify & Release Parcel"}
          </button>
        </form>

        <div className="flex flex-col justify-center rounded-3xl border border-borderc bg-surface p-6 text-center">
          <div className="text-xs font-bold uppercase tracking-wider text-muted">
            Locker / Counter State
          </div>
          <div className="mt-3 flex justify-center">
            {parcelStatus === "RELEASED" ? (
              <PackageCheck className="h-14 w-14 text-emerald-600" />
            ) : (
              <CheckCircle2 className="h-14 w-14 text-slate-400" />
            )}
          </div>
          <div className="mt-2 font-serif text-2xl font-bold text-ink">
            {parcelStatus === "RELEASED" ? "PARCEL RELEASED" : "HELD AT DEPOT"}
          </div>
          {resultMsg && (
            <p className="mt-3 rounded-xl bg-emerald-50 p-3 text-xs font-medium text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
              {resultMsg}
            </p>
          )}
          {errorMsg && (
            <div className="mt-3 flex items-center justify-center gap-2 rounded-xl bg-rose-50 p-3 text-xs font-bold text-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
              <ShieldX className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>
      </div>
    </MockAdapterShell>
  );
}
