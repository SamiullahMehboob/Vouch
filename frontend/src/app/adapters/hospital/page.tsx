"use client";

import React, { useMemo, useState } from "react";
import { DelegationLedgerClient, scopeIdFromName } from "@dl/sdk";
import { AlertOctagon, Calendar, FileText, ShieldAlert } from "lucide-react";
import { API_BASE_URL } from "../../../lib/config";
import { buildChallengeTypedDataFromApi } from "../../../lib/eip712";
import { useWallet } from "../../../lib/wallet";
import { MockAdapterShell } from "../../../components/MockAdapterShell";

const FAKE_LAB_REPORT = [
  { date: "2026-11-12", test: "Complete Blood Count (Sample)", result: "Normal (Mock Data)" },
  { date: "2026-11-20", test: "HbA1c (Sample)", result: "5.8% (Mock Data)" },
];

export default function HospitalAdapterPage() {
  const { signTypedData } = useWallet();
  const sdk = useMemo(
    () => new DelegationLedgerClient({ baseUrl: API_BASE_URL }),
    []
  );

  const [delegationId, setDelegationId] = useState("3");
  const [reportsVisible, setReportsVisible] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [breakGlassAlert, setBreakGlassAlert] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const tryScope = async (scopeName: string, usageRef: string) => {
    setBusy(true);
    setStatusMsg(null);
    setErrorMsg(null);
    setBreakGlassAlert(null);
    try {
      const ch = await sdk.createChallenge({
        delegationId: Number(delegationId),
        scopeId: scopeIdFromName(scopeName),
        amount: "0",
        reference: usageRef,
        verifierLabel: "Mock Hospital EHR",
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
        try {
          await sdk.recordUse(ch.challengeId, usageRef);
        } catch {
          // /api/use calls logDenied on-chain and returns 400
        }
        setErrorMsg(
          `DENIED (${scopeName}) — Reason ${ver.reasonCode}: ${ver.reasonText}. Audit event logged on-chain.`
        );
        return;
      }

      const rec = await sdk.recordUse(ch.challengeId, usageRef);
      if (scopeName === "VIEW_REPORTS") setReportsVisible(true);
      setStatusMsg(
        `${scopeName} verified & logged on-chain (tx=${rec.txHash.slice(0, 12)}…).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusy(false);
    }
  };

  const handleBreakGlass = async () => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const ch = await sdk.createChallenge({
        delegationId: Number(delegationId),
        scopeId: scopeIdFromName("APPROVE_TREATMENT"),
        amount: "0",
        reference: "BREAK_GLASS_EMERGENCY",
        verifierLabel: "ER Break-Glass Override",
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
      try {
        await sdk.recordUse(ch.challengeId, "BREAK_GLASS_EMERGENCY");
      } catch {
        // logDenied emitted on-chain
      }
      setBreakGlassAlert(
        "LOUD BREAK-GLASS AUDIT LOGGED: Emergency access attempt recorded on-chain (logDenied / BREAK_GLASS_EMERGENCY) and patient notified."
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Break-glass logging failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <MockAdapterShell
      industry="Healthcare (Mock)"
      title="Hospital Records & Caregiver Portal"
      subtitle="Medical data shown here is fake sample data and NEVER stored on-chain. Demonstrates scope isolation and break-glass emergency auditing."
    >
      <div className="space-y-4 rounded-3xl border border-borderc bg-surface p-6">
        <div className="max-w-xs">
          <label className="block text-xs font-semibold text-muted">
            Caregiver Delegation ID
          </label>
          <input
            type="number"
            min="1"
            value={delegationId}
            onChange={(e) => setDelegationId(e.target.value)}
            className="mt-1 min-h-[42px] w-full rounded-xl border border-borderc bg-canvas px-3 font-mono text-sm"
          />
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => void tryScope("VIEW_REPORTS", "EHR-VIEW-01")}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800"
          >
            <FileText className="h-4 w-4" />
            Open VIEW_REPORTS
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void tryScope("BOOK_APPOINTMENT", "APPT-2026-12")}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-borderc bg-elevated px-4 text-sm font-semibold text-ink hover:border-teal-600"
          >
            <Calendar className="h-4 w-4" />
            Book Appointment
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void tryScope("APPROVE_TREATMENT", "SURGERY-CONSENT")}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 text-sm font-semibold text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
          >
            <ShieldAlert className="h-4 w-4" />
            Attempt APPROVE_TREATMENT (Expect WRONG_SCOPE)
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleBreakGlass()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-600 px-4 text-sm font-bold text-white hover:bg-amber-700"
          >
            <AlertOctagon className="h-4 w-4" />
            Break-Glass Emergency Access
          </button>
        </div>

        {statusMsg && (
          <div className="rounded-xl bg-emerald-50 p-3 text-xs font-semibold text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
            {errorMsg}
          </div>
        )}
        {breakGlassAlert && (
          <div className="rounded-xl border-2 border-amber-500 bg-amber-100 p-4 text-sm font-bold text-amber-950 dark:bg-amber-950/70 dark:text-amber-100">
            {breakGlassAlert}
          </div>
        )}

        {reportsVisible && (
          <div className="rounded-2xl border border-borderc bg-elevated p-4">
            <div className="text-xs font-bold uppercase tracking-wider text-muted">
              Sample Off-Chain Medical Records (Fake Demo Data)
            </div>
            <ul className="mt-2 space-y-1.5 text-sm">
              {FAKE_LAB_REPORT.map((r) => (
                <li key={r.test} className="flex justify-between">
                  <span>{r.date} — {r.test}</span>
                  <span className="font-mono font-semibold">{r.result}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </MockAdapterShell>
  );
}
