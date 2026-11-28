"use client";

import React, { useMemo, useState } from "react";
import { DelegationLedgerClient, scopeIdFromName } from "@dl/sdk";
import { Lock, Unlock } from "lucide-react";
import { API_BASE_URL } from "../../../lib/config";
import { buildChallengeTypedDataFromApi } from "../../../lib/eip712";
import { useWallet } from "../../../lib/wallet";
import { MockAdapterShell } from "../../../components/MockAdapterShell";

export default function SmartHomeAdapterPage() {
  const { signTypedData } = useWallet();
  const sdk = useMemo(
    () => new DelegationLedgerClient({ baseUrl: API_BASE_URL }),
    []
  );

  const [delegationId, setDelegationId] = useState("4");
  const [unlocked, setUnlocked] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const ch = await sdk.createChallenge({
        delegationId: Number(delegationId),
        scopeId: scopeIdFromName("GUEST_ACCESS"),
        amount: "0",
        reference: "FRONT-DOOR-LOCK",
        verifierLabel: "Simulated Smart Door Lock",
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
        setUnlocked(false);
        setErr(
          `DOOR REMAINS LOCKED — Reason ${ver.reasonCode}: ${ver.reasonText} (${ver.minimalDisclosure.timeWindowDescription})`
        );
        return;
      }
      const rec = await sdk.recordUse(ch.challengeId, "FRONT-DOOR-UNLOCK");
      setUnlocked(true);
      setMsg(
        `Door unlocked! Window: ${ver.minimalDisclosure.timeWindowDescription} (tx=${rec.txHash.slice(0, 12)}…).`
      );
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Unlock failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <MockAdapterShell
      industry="Smart Home (Mock)"
      title="Guest Digital Key & Smart Door"
      subtitle="Checks GUEST_ACCESS time windows and expiry on-chain before unlocking a simulated smart door."
    >
      <div className="grid gap-6 md:grid-cols-2">
        <form
          onSubmit={handleUnlock}
          className="space-y-4 rounded-3xl border border-borderc bg-surface p-6"
        >
          <label className="block text-xs font-semibold text-muted">
            Guest Delegation ID (GUEST_ACCESS)
          </label>
          <input
            type="number"
            min="1"
            value={delegationId}
            onChange={(e) => setDelegationId(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-borderc bg-canvas px-3 font-mono text-sm"
          />
          <button
            type="submit"
            disabled={busy}
            className="min-h-[46px] w-full rounded-xl bg-teal-700 text-sm font-bold text-white hover:bg-teal-800"
          >
            {busy ? "Checking Key & Schedule..." : "Tap Digital Key to Unlock"}
          </button>
        </form>

        <div className="flex flex-col items-center justify-center rounded-3xl border border-borderc bg-surface p-6 text-center">
          {unlocked ? (
            <Unlock className="h-14 w-14 text-emerald-600" />
          ) : (
            <Lock className="h-14 w-14 text-slate-400" />
          )}
          <div className="mt-2 font-serif text-2xl font-bold text-ink">
            {unlocked ? "DOOR UNLOCKED" : "DOOR LOCKED"}
          </div>
          {msg && <p className="mt-2 text-xs font-medium text-emerald-700">{msg}</p>}
          {err && <p className="mt-2 text-xs font-semibold text-rose-700">{err}</p>}
        </div>
      </div>
    </MockAdapterShell>
  );
}
